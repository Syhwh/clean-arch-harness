export interface PasswordResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface PasswordResetRepository {
  create(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<PasswordResetToken | null>;
}

/**
 * Consumes the token, updates the password, and revokes every session the
 * user holds — in one transaction. A failure anywhere rolls everything
 * back, so a token can never be burned without the password changing.
 * Returns false when the token was already consumed (raced duplicate).
 */
export interface PasswordResetUnitOfWork {
  commitReset(input: {
    tokenId: string;
    userId: string;
    passwordHash: string;
    now: Date;
  }): Promise<boolean>;
}
