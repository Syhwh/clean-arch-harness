import type { RequestHandler } from 'express';
import { Types } from 'mongoose';
import type { AccessTokenService } from '../application/ports/access-token.service.js';
import type { MembershipStatusChecker } from '../application/ports/membership-status.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';

const bearerToken = (header: string | undefined): string | null =>
  header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

/**
 * Stateless request authentication from the access token, plus a cached
 * membership-status check so a deactivated member loses API access within
 * the cache TTL instead of the token lifetime. Organization context comes
 * from the token claims, which were resolved server-side at issue time.
 */
export const createAuthenticate = (
  accessTokens: AccessTokenService,
  membershipStatus: MembershipStatusChecker,
): RequestHandler =>
  asyncHandler(async (request, _response, next) => {
    const token = bearerToken(request.header('authorization'));
    const claims = token ? accessTokens.verify(token) : null;

    if (!claims || !(await membershipStatus.isMembershipActive(claims.membershipId))) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
    }

    request.auth = {
      userId: new Types.ObjectId(claims.userId),
      organizationId: new Types.ObjectId(claims.organizationId),
      membershipId: new Types.ObjectId(claims.membershipId),
      role: claims.role,
    };
    next();
  });

/** Sets request.auth when a valid token with an active membership is present; never rejects. */
export const createOptionalAuthenticate = (
  accessTokens: AccessTokenService,
  membershipStatus: MembershipStatusChecker,
): RequestHandler =>
  asyncHandler(async (request, _response, next) => {
    const token = bearerToken(request.header('authorization'));
    const claims = token ? accessTokens.verify(token) : null;

    if (claims && (await membershipStatus.isMembershipActive(claims.membershipId))) {
      request.auth = {
        userId: new Types.ObjectId(claims.userId),
        organizationId: new Types.ObjectId(claims.organizationId),
        membershipId: new Types.ObjectId(claims.membershipId),
        role: claims.role,
      };
    }
    next();
  });
