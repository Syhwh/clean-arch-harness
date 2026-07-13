import type { ErrorRequestHandler } from 'express';
import {
  AlreadyMemberError,
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  InvitationEmailMismatchError,
  InvitationInvalidError,
  InvitationManagementForbiddenError,
  InvitationNotFoundError,
  InvitationPendingExistsError,
  LastAdminError,
  MemberManagementForbiddenError,
  MemberNotFoundError,
  MembershipRequiredError,
  NewUserDetailsRequiredError,
  PasswordResetInvalidError,
  RefreshTokenInvalidError,
  RefreshTokenReuseError,
  SelfMemberActionError,
} from '../application/errors/auth.errors.js';
import { AppError } from '../../../shared/errors/app-error.js';

const statusByError: ReadonlyArray<[new () => Error & { code: string }, number]> = [
  [InvalidCredentialsError, 401],
  [RefreshTokenInvalidError, 401],
  [RefreshTokenReuseError, 401],
  [MembershipRequiredError, 403],
  [InvitationEmailMismatchError, 403],
  [InvitationManagementForbiddenError, 403],
  [MemberManagementForbiddenError, 403],
  [MemberNotFoundError, 404],
  [SelfMemberActionError, 422],
  [LastAdminError, 409],
  [InvitationNotFoundError, 404],
  [EmailAlreadyInUseError, 409],
  [AlreadyMemberError, 409],
  [InvitationPendingExistsError, 409],
  [InvitationInvalidError, 400],
  [NewUserDetailsRequiredError, 400],
  [PasswordResetInvalidError, 400],
];

export const translateAuthErrors: ErrorRequestHandler = (error, _request, _response, next) => {
  for (const [ErrorClass, status] of statusByError) {
    if (error instanceof ErrorClass) {
      next(new AppError(status, error.code, error.message));
      return;
    }
  }
  next(error);
};
