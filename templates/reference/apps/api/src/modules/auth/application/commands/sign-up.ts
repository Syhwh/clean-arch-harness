import type { PasswordHasher } from '../ports/password-hasher.js';
import type { SignUpUnitOfWork } from '../ports/sign-up.unit-of-work.js';
import type { IdGenerator } from '../ports/system.js';
import type { IssuedSession, SessionIssuer } from '../session/session-issuer.js';

export interface SignUpCommand {
  email: string;
  password: string;
  displayName: string;
  organizationName: string;
}

interface SignUpDependencies {
  unitOfWork: SignUpUnitOfWork;
  passwordHasher: PasswordHasher;
  issueSession: SessionIssuer;
  ids: IdGenerator;
}

const toSlug = (name: string): string => {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80);
  return base.length > 0 ? base : 'organization';
};

export const createSignUp =
  (dependencies: SignUpDependencies) =>
  async (command: SignUpCommand): Promise<IssuedSession> => {
    const email = command.email.trim().toLowerCase();
    const passwordHash = await dependencies.passwordHasher.hash(command.password);
    const suffix = dependencies.ids.next().replaceAll('-', '').slice(0, 6);

    const { user, membership } = await dependencies.unitOfWork.commitSignUp({
      email,
      displayName: command.displayName,
      passwordHash,
      organizationName: command.organizationName,
      organizationSlug: `${toSlug(command.organizationName)}-${suffix}`,
    });

    return dependencies.issueSession({
      user,
      activeMembership: membership,
      memberships: [membership],
    });
  };

export type SignUp = ReturnType<typeof createSignUp>;
