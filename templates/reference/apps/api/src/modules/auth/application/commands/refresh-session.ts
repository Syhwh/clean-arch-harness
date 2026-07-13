import {
  MembershipRequiredError,
  RefreshTokenInvalidError,
  RefreshTokenReuseError,
} from '../errors/auth.errors.js';
import type { MembershipRepository, UserAccountRepository } from '../ports/identity.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { RefreshSessionRepository } from '../ports/refresh-session.repository.js';
import type { Clock } from '../ports/system.js';
import type { IssuedSession, SessionIssuer } from '../session/session-issuer.js';

export interface RefreshSessionCommand {
  refreshToken: string;
}

interface RefreshSessionDependencies {
  refreshSessions: RefreshSessionRepository;
  userAccounts: UserAccountRepository;
  memberships: MembershipRepository;
  opaqueTokens: OpaqueTokenService;
  clock: Clock;
  issueSession: SessionIssuer;
}

/**
 * Rotating refresh: every use consumes the token and issues a new one in
 * the same family. A consumed token presented again is treated as theft —
 * the whole family is revoked.
 */
export const createRefreshSession =
  (dependencies: RefreshSessionDependencies) =>
  async (command: RefreshSessionCommand): Promise<IssuedSession> => {
    const now = dependencies.clock.now();
    const session = await dependencies.refreshSessions.findByTokenHash(
      dependencies.opaqueTokens.hash(command.refreshToken),
    );

    if (!session) throw new RefreshTokenInvalidError();
    if (session.revokedAt) throw new RefreshTokenInvalidError();
    if (session.rotatedAt) {
      await dependencies.refreshSessions.revokeFamily(session.familyId, now);
      throw new RefreshTokenReuseError();
    }
    if (session.expiresAt.getTime() <= now.getTime()) throw new RefreshTokenInvalidError();

    const [user, memberships] = await Promise.all([
      dependencies.userAccounts.findById(session.userId),
      dependencies.memberships.listActiveForUser(session.userId),
    ]);
    const activeMembership = memberships.find(
      (membership) => membership.organizationId === session.organizationId,
    );

    if (!user || !activeMembership) {
      await dependencies.refreshSessions.revokeFamily(session.familyId, now);
      throw new MembershipRequiredError();
    }

    // Atomic consumption closes the race the earlier checks cannot: of any
    // number of concurrent refreshes with the same token, exactly one gets
    // to mint a successor. A loser here means the token was used twice.
    const consumed = await dependencies.refreshSessions.consumeForRotation(session.id, now);
    if (!consumed) {
      await dependencies.refreshSessions.revokeFamily(session.familyId, now);
      throw new RefreshTokenReuseError();
    }

    return dependencies.issueSession({
      user,
      activeMembership,
      memberships,
      familyId: session.familyId,
    });
  };

export type RefreshSession = ReturnType<typeof createRefreshSession>;
