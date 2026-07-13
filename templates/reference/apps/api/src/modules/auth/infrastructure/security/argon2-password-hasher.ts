import argon2 from 'argon2';
import type { PasswordHasher } from '../../application/ports/password-hasher.js';

/** argon2id with library defaults (64 MiB memory, 3 iterations) — the OWASP-recommended KDF. */
export class Argon2PasswordHasher implements PasswordHasher {
  hash(plainText: string): Promise<string> {
    return argon2.hash(plainText, { type: argon2.argon2id });
  }

  async verify(hash: string, plainText: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plainText);
    } catch {
      return false;
    }
  }
}
