import { InvalidCredentialsError, MembershipRequiredError } from '../errors/auth.errors.js';
import type { MembershipRepository, UserAccountRepository } from '../ports/identity.repository.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type { IssuedSession, SessionIssuer } from '../session/session-issuer.js';

export interface LoginCommand {
  email: string;
  password: string;
}

interface LoginDependencies {
  userAccounts: UserAccountRepository;
  memberships: MembershipRepository;
  passwordHasher: PasswordHasher;
  issueSession: SessionIssuer;
}

export const createLogin =
  (dependencies: LoginDependencies) =>
  async (command: LoginCommand): Promise<IssuedSession> => {
    const email = command.email.trim().toLowerCase();
    const user = await dependencies.userAccounts.findByEmailWithCredentials(email);

    if (!user?.passwordHash) {
      // Burn comparable time so a missing account is not distinguishable
      // from a wrong password by response latency.
      await dependencies.passwordHasher.hash(command.password);
      throw new InvalidCredentialsError();
    }

    const passwordMatches = await dependencies.passwordHasher.verify(
      user.passwordHash,
      command.password,
    );
    if (!passwordMatches) throw new InvalidCredentialsError();

    const memberships = await dependencies.memberships.listActiveForUser(user.id);
    const activeMembership = memberships[0];
    if (!activeMembership) throw new MembershipRequiredError();

    return dependencies.issueSession({
      user: { id: user.id, email: user.email, displayName: user.displayName },
      activeMembership,
      memberships,
    });
  };

export type Login = ReturnType<typeof createLogin>;
