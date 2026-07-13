import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { RefreshSessionRepository } from '../ports/refresh-session.repository.js';
import type { Clock } from '../ports/system.js';

export interface LogoutCommand {
  refreshToken: string;
}

interface LogoutDependencies {
  refreshSessions: RefreshSessionRepository;
  opaqueTokens: OpaqueTokenService;
  clock: Clock;
}

/** Idempotent: logging out with an unknown or already-revoked token succeeds silently. */
export const createLogout =
  (dependencies: LogoutDependencies) =>
  async (command: LogoutCommand): Promise<void> => {
    const session = await dependencies.refreshSessions.findByTokenHash(
      dependencies.opaqueTokens.hash(command.refreshToken),
    );
    if (!session) return;

    await dependencies.refreshSessions.revokeFamily(session.familyId, dependencies.clock.now());
  };

export type Logout = ReturnType<typeof createLogout>;
