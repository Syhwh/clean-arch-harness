import type { MembershipRole } from '@incidentflow/contracts';

export interface AccessTokenClaims {
  userId: string;
  organizationId: string;
  membershipId: string;
  role: MembershipRole;
}

export interface AccessTokenService {
  sign(claims: AccessTokenClaims): { token: string; expiresInSeconds: number };
  /** Returns null for any invalid, expired, or malformed token. */
  verify(token: string): AccessTokenClaims | null;
}
