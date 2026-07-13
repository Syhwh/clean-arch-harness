import jwt, { type JwtPayload } from 'jsonwebtoken';
import { isValidObjectId } from 'mongoose';
import { membershipRoles, type MembershipRole } from '@incidentflow/contracts';
import type {
  AccessTokenClaims,
  AccessTokenService,
} from '../../application/ports/access-token.service.js';

const ISSUER = 'incidentflow-api';
const AUDIENCE = 'incidentflow';

export class JwtAccessTokenService implements AccessTokenService {
  public constructor(private readonly options: { secret: string; ttlSeconds: number }) {}

  sign(claims: AccessTokenClaims): { token: string; expiresInSeconds: number } {
    const token = jwt.sign(
      { org: claims.organizationId, mem: claims.membershipId, role: claims.role },
      this.options.secret,
      {
        subject: claims.userId,
        expiresIn: this.options.ttlSeconds,
        issuer: ISSUER,
        audience: AUDIENCE,
      },
    );
    return { token, expiresInSeconds: this.options.ttlSeconds };
  }

  verify(token: string): AccessTokenClaims | null {
    let payload: JwtPayload | string;
    try {
      payload = jwt.verify(token, this.options.secret, { issuer: ISSUER, audience: AUDIENCE });
    } catch {
      return null;
    }
    if (typeof payload === 'string') return null;

    const { sub, org, mem, role } = payload as JwtPayload & {
      org?: unknown;
      mem?: unknown;
      role?: unknown;
    };
    if (
      typeof sub !== 'string' ||
      typeof org !== 'string' ||
      typeof mem !== 'string' ||
      typeof role !== 'string' ||
      !isValidObjectId(sub) ||
      !isValidObjectId(org) ||
      !isValidObjectId(mem) ||
      !(membershipRoles as readonly string[]).includes(role)
    ) {
      return null;
    }

    return {
      userId: sub,
      organizationId: org,
      membershipId: mem,
      role: role as MembershipRole,
    };
  }
}
