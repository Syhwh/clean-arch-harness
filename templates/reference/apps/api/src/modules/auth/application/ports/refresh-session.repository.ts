export interface RefreshSession {
  id: string;
  /** All rotations of one login share a family; reuse revokes the family. */
  familyId: string;
  tokenHash: string;
  userId: string;
  organizationId: string;
  membershipId: string;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
}

export interface RefreshSessionRepository {
  create(session: Omit<RefreshSession, 'id' | 'rotatedAt' | 'revokedAt'>): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<RefreshSession | null>;
  /**
   * Atomically consumes the session for rotation: succeeds only when the
   * session is still unrotated and unrevoked. Exactly one of any number of
   * concurrent refreshes can win; the losers must be treated as reuse.
   */
  consumeForRotation(sessionId: string, rotatedAt: Date): Promise<boolean>;
  revokeFamily(familyId: string, revokedAt: Date): Promise<void>;
  /** Kills every session the user holds in one organization (offboarding). */
  revokeAllForUser(userId: string, organizationId: string, revokedAt: Date): Promise<void>;
  /** Kills every session the user holds anywhere (password reset). */
  revokeEverywhereForUser(userId: string, revokedAt: Date): Promise<void>;
}
