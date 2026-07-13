import { InvalidCredentialsError, MembershipRequiredError } from '../errors/auth.errors.js';
import type {
  AuthUserAccount,
  MembershipRepository,
  MembershipView,
  UserAccountRepository,
} from '../ports/identity.repository.js';

export interface GetMeQuery {
  userId: string;
  organizationId: string;
}

export interface MeView {
  user: AuthUserAccount;
  activeOrganization: MembershipView;
  memberships: MembershipView[];
}

interface GetMeDependencies {
  userAccounts: UserAccountRepository;
  memberships: MembershipRepository;
}

export const createGetMe =
  (dependencies: GetMeDependencies) =>
  async (query: GetMeQuery): Promise<MeView> => {
    const [user, memberships] = await Promise.all([
      dependencies.userAccounts.findById(query.userId),
      dependencies.memberships.listActiveForUser(query.userId),
    ]);
    if (!user) throw new InvalidCredentialsError();

    const activeOrganization = memberships.find(
      (membership) => membership.organizationId === query.organizationId,
    );
    if (!activeOrganization) throw new MembershipRequiredError();

    return { user, activeOrganization, memberships };
  };

export type GetMe = ReturnType<typeof createGetMe>;
