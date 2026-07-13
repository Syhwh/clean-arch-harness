/**
 * Opaque tokens (refresh tokens, invitation tokens) are random secrets the
 * client holds; only their hash is ever persisted, so a database leak does
 * not leak usable tokens.
 */
export interface OpaqueTokenService {
  generate(): { token: string; hash: string };
  hash(token: string): string;
}
