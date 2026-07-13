import type { AccessTokenService } from '../ports/access-token.service.js';
import type { AuthUserAccount, MembershipView } from '../ports/identity.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { RefreshSessionRepository } from '../ports/refresh-session.repository.js';
import type { Clock, IdGenerator } from '../ports/system.js';

export interface IssuedSession {
  accessToken: string;
  accessTokenExpiresInSeconds: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: AuthUserAccount;
  activeOrganization: MembershipView;
  memberships: MembershipView[];
}

interface SessionIssuerDependencies {
  refreshSessions: RefreshSessionRepository;
  accessTokens: AccessTokenService;
  opaqueTokens: OpaqueTokenService;
  clock: Clock;
  ids: IdGenerator;
  refreshTokenTtlMs: number;
}

/**
 * Single place where a session comes to exist: persists a hashed refresh
 * token (new family unless rotating within one) and signs the access token
 * carrying the active organization context.
 */
export const createSessionIssuer =
  (dependencies: SessionIssuerDependencies) =>
  async (input: {
    user: AuthUserAccount;
    activeMembership: MembershipView;
    memberships: MembershipView[];
    familyId?: string;
  }): Promise<IssuedSession> => {
    const familyId = input.familyId ?? dependencies.ids.next();
    const refresh = dependencies.opaqueTokens.generate();
    const refreshTokenExpiresAt = new Date(
      dependencies.clock.now().getTime() + dependencies.refreshTokenTtlMs,
    );

    await dependencies.refreshSessions.create({
      familyId,
      tokenHash: refresh.hash,
      userId: input.user.id,
      organizationId: input.activeMembership.organizationId,
      membershipId: input.activeMembership.membershipId,
      expiresAt: refreshTokenExpiresAt,
    });

    const access = dependencies.accessTokens.sign({
      userId: input.user.id,
      organizationId: input.activeMembership.organizationId,
      membershipId: input.activeMembership.membershipId,
      role: input.activeMembership.role,
    });

    return {
      accessToken: access.token,
      accessTokenExpiresInSeconds: access.expiresInSeconds,
      refreshToken: refresh.token,
      refreshTokenExpiresAt,
      user: input.user,
      activeOrganization: input.activeMembership,
      memberships: input.memberships,
    };
  };

export type SessionIssuer = ReturnType<typeof createSessionIssuer>;
