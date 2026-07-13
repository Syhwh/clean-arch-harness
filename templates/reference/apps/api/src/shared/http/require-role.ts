import type { RequestHandler } from 'express';
import type { MembershipRole } from '@incidentflow/contracts';
import { AppError } from '../errors/app-error.js';

export const requireRole = (...roles: MembershipRole[]): RequestHandler =>
  (request, _response, next) => {
    if (!request.auth) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
      return;
    }
    if (!roles.includes(request.auth.role)) {
      next(new AppError(403, 'ROLE_FORBIDDEN', 'This action requires a different role.'));
      return;
    }
    next();
  };
