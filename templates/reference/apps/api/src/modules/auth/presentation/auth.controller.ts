import type { Request, RequestHandler } from 'express';
import type {
  AuthSessionResponse,
  Invitation,
  InvitationListResponse,
  MeResponse,
  MemberListResponse,
  MembershipSummary,
} from '@incidentflow/contracts';
import {
  acceptInvitationRequestSchema,
  createInvitationRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  resetPasswordRequestSchema,
  signUpRequestSchema,
  switchOrganizationRequestSchema,
  updateMemberRoleRequestSchema,
} from '@incidentflow/contracts';
import type { AcceptInvitation } from '../application/commands/accept-invitation.js';
import type { CreateInvitation } from '../application/commands/create-invitation.js';
import type { Login } from '../application/commands/login.js';
import type { Logout } from '../application/commands/logout.js';
import type {
  RequestPasswordReset,
  ResetPassword,
} from '../application/commands/password-reset.js';
import type { RefreshSession } from '../application/commands/refresh-session.js';
import type { ResendInvitation } from '../application/commands/resend-invitation.js';
import type { RevokeInvitation } from '../application/commands/revoke-invitation.js';
import type { SignUp } from '../application/commands/sign-up.js';
import type { SwitchOrganization } from '../application/commands/switch-organization.js';
import type {
  ChangeMemberRole,
  DeactivateMember,
  ReactivateMember,
} from '../application/commands/manage-member.js';
import type { GetMe } from '../application/queries/get-me.js';
import type { ListInvitations } from '../application/queries/list-invitations.js';
import type { ListMembers } from '../application/queries/list-members.js';
import type { MembershipView } from '../application/ports/identity.repository.js';
import type { InvitationRecord } from '../application/ports/invitation.repository.js';
import type { IssuedSession } from '../application/session/session-issuer.js';
import { RefreshTokenInvalidError } from '../application/errors/auth.errors.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';
import {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
  type RefreshCookieOptions,
} from './refresh-cookie.js';

const requireAuth = (request: Request): NonNullable<Request['auth']> => {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  return request.auth;
};

const toMembershipSummary = (membership: MembershipView): MembershipSummary => ({
  organizationId: membership.organizationId,
  organizationName: membership.organizationName,
  role: membership.role,
});

const toSessionResponse = (session: IssuedSession): AuthSessionResponse => ({
  accessToken: session.accessToken,
  accessTokenExpiresInSeconds: session.accessTokenExpiresInSeconds,
  user: session.user,
  activeOrganization: toMembershipSummary(session.activeOrganization),
  memberships: session.memberships.map(toMembershipSummary),
});

const toInvitationResponse = (invitation: InvitationRecord, inviteUrl?: string): Invitation => ({
  id: invitation.id,
  email: invitation.email,
  role: invitation.role,
  status: invitation.status,
  expiresAt: invitation.expiresAt.toISOString(),
  createdAt: invitation.createdAt.toISOString(),
  mailStatus: invitation.mailStatus,
  ...(inviteUrl === undefined ? {} : { inviteUrl }),
});

export interface AuthControllerDependencies {
  signUp: SignUp;
  login: Login;
  refreshSession: RefreshSession;
  logout: Logout;
  switchOrganization: SwitchOrganization;
  getMe: GetMe;
  acceptInvitation: AcceptInvitation;
  requestPasswordReset: RequestPasswordReset;
  resetPassword: ResetPassword;
  cookies: RefreshCookieOptions;
}

export const createAuthControllers = (deps: AuthControllerDependencies) => ({
  signUp: asyncHandler(async (request, response) => {
    const body = signUpRequestSchema.parse(request.body);
    const session = await deps.signUp(body);

    setRefreshCookie(response, session.refreshToken, session.refreshTokenExpiresAt, deps.cookies);
    response.status(201).json(toSessionResponse(session));
  }),

  login: asyncHandler(async (request, response) => {
    const body = loginRequestSchema.parse(request.body);
    const session = await deps.login(body);

    setRefreshCookie(response, session.refreshToken, session.refreshTokenExpiresAt, deps.cookies);
    response.status(200).json(toSessionResponse(session));
  }),

  refresh: asyncHandler(async (request, response) => {
    const refreshToken = readRefreshCookie(request);
    if (!refreshToken) throw new RefreshTokenInvalidError();

    const session = await deps.refreshSession({ refreshToken });

    setRefreshCookie(response, session.refreshToken, session.refreshTokenExpiresAt, deps.cookies);
    response.status(200).json(toSessionResponse(session));
  }),

  logout: asyncHandler(async (request, response) => {
    const refreshToken = readRefreshCookie(request);
    if (refreshToken) await deps.logout({ refreshToken });

    clearRefreshCookie(response, deps.cookies);
    response.status(204).end();
  }),

  me: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const me = await deps.getMe({
      userId: auth.userId.toString(),
      organizationId: auth.organizationId.toString(),
    });

    const payload: MeResponse = {
      user: me.user,
      activeOrganization: toMembershipSummary(me.activeOrganization),
      memberships: me.memberships.map(toMembershipSummary),
    };
    response.status(200).json(payload);
  }),

  switchOrganization: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = switchOrganizationRequestSchema.parse(request.body);

    const session = await deps.switchOrganization({
      userId: auth.userId.toString(),
      organizationId: body.organizationId,
      currentRefreshToken: readRefreshCookie(request),
    });

    setRefreshCookie(response, session.refreshToken, session.refreshTokenExpiresAt, deps.cookies);
    response.status(200).json(toSessionResponse(session));
  }),

  forgotPassword: asyncHandler(async (request, response) => {
    const body = forgotPasswordRequestSchema.parse(request.body);
    await deps.requestPasswordReset(body);
    // Identical answer whether or not the account exists.
    response.status(202).json({ status: 'accepted' });
  }),

  resetPassword: asyncHandler(async (request, response) => {
    const body = resetPasswordRequestSchema.parse(request.body);
    await deps.resetPassword(body);
    response.status(204).end();
  }),

  acceptInvitation: asyncHandler(async (request, response) => {
    const body = acceptInvitationRequestSchema.parse(request.body);
    const result = await deps.acceptInvitation({
      token: body.token,
      actor: request.auth ? { userId: request.auth.userId.toString() } : null,
      newUser:
        body.displayName && body.password
          ? { displayName: body.displayName, password: body.password }
          : null,
    });

    if (result.session) {
      setRefreshCookie(
        response,
        result.session.refreshToken,
        result.session.refreshTokenExpiresAt,
        deps.cookies,
      );
    }
    response.status(200).json({
      membership: toMembershipSummary(result.membership),
      session: result.session ? toSessionResponse(result.session) : null,
    });
  }),
});

export const createListMembersController = (listMembers: ListMembers): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const members = await listMembers({ organizationId: auth.organizationId.toString() });

    const payload: MemberListResponse = { items: members };
    response.status(200).json(payload);
  });

export interface MemberControllerDependencies {
  changeMemberRole: ChangeMemberRole;
  deactivateMember: DeactivateMember;
  reactivateMember: ReactivateMember;
}

export const createMemberControllers = (deps: MemberControllerDependencies) => {
  const memberContext = (request: Request) => {
    const auth = requireAuth(request);
    return {
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      targetUserId: typeof request.params.userId === 'string' ? request.params.userId : '',
    };
  };

  return {
    changeRole: asyncHandler(async (request, response) => {
      const body = updateMemberRoleRequestSchema.parse(request.body);
      await deps.changeMemberRole({ ...memberContext(request), role: body.role });
      response.status(204).end();
    }),
    deactivate: asyncHandler(async (request, response) => {
      await deps.deactivateMember(memberContext(request));
      response.status(204).end();
    }),
    reactivate: asyncHandler(async (request, response) => {
      await deps.reactivateMember(memberContext(request));
      response.status(204).end();
    }),
  };
};

export type MemberControllers = ReturnType<typeof createMemberControllers>;

export interface InvitationControllerDependencies {
  createInvitation: CreateInvitation;
  resendInvitation: ResendInvitation;
  revokeInvitation: RevokeInvitation;
  listInvitations: ListInvitations;
}

export const createInvitationControllers = (deps: InvitationControllerDependencies) => ({
  create: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = createInvitationRequestSchema.parse(request.body);

    const { invitation, inviteUrl } = await deps.createInvitation({
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      email: body.email,
      role: body.role,
    });

    response.status(201).json(toInvitationResponse(invitation, inviteUrl));
  }),

  list: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const invitations = await deps.listInvitations({
      organizationId: auth.organizationId.toString(),
      actorRole: auth.role,
    });

    const payload: InvitationListResponse = {
      items: invitations.map((invitation) => toInvitationResponse(invitation)),
    };
    response.status(200).json(payload);
  }),

  resend: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const invitationId = typeof request.params.id === 'string' ? request.params.id : '';

    const { invitation, inviteUrl } = await deps.resendInvitation({
      invitationId,
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
    });

    response.status(200).json(toInvitationResponse(invitation, inviteUrl));
  }),

  revoke: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const invitationId = typeof request.params.id === 'string' ? request.params.id : '';

    await deps.revokeInvitation({
      invitationId,
      organizationId: auth.organizationId.toString(),
      actorRole: auth.role,
    });

    response.status(204).end();
  }),
});

export type AuthControllers = ReturnType<typeof createAuthControllers>;
export type InvitationControllers = ReturnType<typeof createInvitationControllers>;
export type { RequestHandler };
