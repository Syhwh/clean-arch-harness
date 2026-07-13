/** Application errors stay framework-free; HTTP status is assigned at the presentation edge. */

export class InvalidCredentialsError extends Error {
  public readonly code = 'AUTH_INVALID_CREDENTIALS';

  public constructor() {
    super('Email or password is incorrect.');
    this.name = 'InvalidCredentialsError';
  }
}

export class EmailAlreadyInUseError extends Error {
  public readonly code = 'AUTH_EMAIL_IN_USE';

  public constructor() {
    super('An account with this email already exists.');
    this.name = 'EmailAlreadyInUseError';
  }
}

export class MembershipRequiredError extends Error {
  public readonly code = 'AUTH_MEMBERSHIP_REQUIRED';

  public constructor() {
    super('No active organization membership exists for this account.');
    this.name = 'MembershipRequiredError';
  }
}

export class RefreshTokenInvalidError extends Error {
  public readonly code = 'AUTH_REFRESH_INVALID';

  public constructor() {
    super('The session is no longer valid. Sign in again.');
    this.name = 'RefreshTokenInvalidError';
  }
}

export class RefreshTokenReuseError extends Error {
  public readonly code = 'AUTH_REFRESH_REUSED';

  public constructor() {
    super('The session was invalidated because a used refresh token was presented again.');
    this.name = 'RefreshTokenReuseError';
  }
}

export class InvitationInvalidError extends Error {
  public readonly code = 'INVITATION_INVALID';

  public constructor() {
    super('The invitation is invalid, expired, or already used.');
    this.name = 'InvitationInvalidError';
  }
}

export class InvitationEmailMismatchError extends Error {
  public readonly code = 'INVITATION_EMAIL_MISMATCH';

  public constructor() {
    super('The invitation was issued for a different account.');
    this.name = 'InvitationEmailMismatchError';
  }
}

export class InvitationPendingExistsError extends Error {
  public readonly code = 'INVITATION_PENDING_EXISTS';

  public constructor() {
    super('A pending invitation for this email already exists.');
    this.name = 'InvitationPendingExistsError';
  }
}

export class InvitationNotFoundError extends Error {
  public readonly code = 'INVITATION_NOT_FOUND';

  public constructor() {
    super('The invitation was not found.');
    this.name = 'InvitationNotFoundError';
  }
}

export class AlreadyMemberError extends Error {
  public readonly code = 'AUTH_ALREADY_MEMBER';

  public constructor() {
    super('This user already belongs to the organization.');
    this.name = 'AlreadyMemberError';
  }
}

export class NewUserDetailsRequiredError extends Error {
  public readonly code = 'AUTH_NEW_USER_DETAILS_REQUIRED';

  public constructor() {
    super('A display name and password are required to accept this invitation.');
    this.name = 'NewUserDetailsRequiredError';
  }
}

export class PasswordResetInvalidError extends Error {
  public readonly code = 'AUTH_RESET_INVALID';

  public constructor() {
    super('The password reset link is invalid, expired, or already used.');
    this.name = 'PasswordResetInvalidError';
  }
}

export class MemberManagementForbiddenError extends Error {
  public readonly code = 'MEMBER_MANAGEMENT_FORBIDDEN';

  public constructor() {
    super('Only organization admins can manage members.');
    this.name = 'MemberManagementForbiddenError';
  }
}

export class SelfMemberActionError extends Error {
  public readonly code = 'MEMBER_SELF_ACTION';

  public constructor() {
    super('You cannot change your own membership; ask another admin.');
    this.name = 'SelfMemberActionError';
  }
}

export class LastAdminError extends Error {
  public readonly code = 'MEMBER_LAST_ADMIN';

  public constructor() {
    super('The organization must keep at least one active admin.');
    this.name = 'LastAdminError';
  }
}

export class MemberNotFoundError extends Error {
  public readonly code = 'MEMBER_NOT_FOUND';

  public constructor() {
    super('The member was not found in this organization.');
    this.name = 'MemberNotFoundError';
  }
}

export class InvitationManagementForbiddenError extends Error {
  public readonly code = 'INVITATION_MANAGEMENT_FORBIDDEN';

  public constructor() {
    super('Only organization admins can manage invitations.');
    this.name = 'InvitationManagementForbiddenError';
  }
}
