import { InvalidCredentialsError, MembershipRequiredError } from '../errors/auth.errors.js';
import type { MembershipRepository, UserAccountRepository } from '../ports/identity.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { RefreshSessionRepository } from '../ports/refresh-session.repository.js';
import type { Clock } from '../ports/system.js';
import type { IssuedSession, SessionIssuer } from '../session/session-issuer.js';

export interface SwitchOrganizationCommand {
  userId: string;
  organizationId: string;
  /** The caller's current refresh token, so its family can be retired. */
  currentRefreshToken: string | null;
}

interface SwitchOrganizationDependencies {
  userAccounts: UserAccountRepository;
  memberships: MembershipRepository;
  refreshSessions: RefreshSessionRepository;
  opaqueTokens: OpaqueTokenService;
  clock: Clock;
  issueSession: SessionIssuer;
}

export const createSwitchOrganization =
  (dependencies: SwitchOrganizationDependencies) =>
  async (command: SwitchOrganizationCommand): Promise<IssuedSession> => {
    const [user, memberships, targetMembership] = await Promise.all([
      dependencies.userAccounts.findById(command.userId),
      dependencies.memberships.listActiveForUser(command.userId),
      dependencies.memberships.findActiveForOrganization(command.userId, command.organizationId),
    ]);

    if (!user) throw new InvalidCredentialsError();
    if (!targetMembership) throw new MembershipRequiredError();

    if (command.currentRefreshToken) {
      const currentSession = await dependencies.refreshSessions.findByTokenHash(
        dependencies.opaqueTokens.hash(command.currentRefreshToken),
      );
      if (currentSession && currentSession.userId === command.userId) {
        await dependencies.refreshSessions.revokeFamily(
          currentSession.familyId,
          dependencies.clock.now(),
        );
      }
    }

    return dependencies.issueSession({
      user,
      activeMembership: targetMembership,
      memberships,
    });
  };

export type SwitchOrganization = ReturnType<typeof createSwitchOrganization>;
