import type { RequestHandler, Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { Logger } from 'pino';
import { createAcceptInvitation } from './application/commands/accept-invitation.js';
import { createCreateInvitation } from './application/commands/create-invitation.js';
import { createLogin } from './application/commands/login.js';
import {
  createChangeMemberRole,
  createDeactivateMember,
  createReactivateMember,
} from './application/commands/manage-member.js';
import { createLogout } from './application/commands/logout.js';
import {
  createRequestPasswordReset,
  createResetPassword,
} from './application/commands/password-reset.js';
import { createRefreshSession } from './application/commands/refresh-session.js';
import { createResendInvitation } from './application/commands/resend-invitation.js';
import { createRevokeInvitation } from './application/commands/revoke-invitation.js';
import { createSignUp } from './application/commands/sign-up.js';
import { createSwitchOrganization } from './application/commands/switch-organization.js';
import { createGetMe } from './application/queries/get-me.js';
import { createListInvitations } from './application/queries/list-invitations.js';
import { createListMembers } from './application/queries/list-members.js';
import { createSessionIssuer } from './application/session/session-issuer.js';
import type { MailSender } from '../../shared/mail/mail.port.js';
import { MongoAcceptInvitationUnitOfWork } from './infrastructure/persistence/mongo-accept-invitation.unit-of-work.js';
import { MongoInvitationRepository } from './infrastructure/persistence/mongo-invitation.repository.js';
import {
  createCachedMembershipStatusChecker,
  MongoMembershipStatusChecker,
} from './infrastructure/persistence/membership-status.checker.js';
import { MongoMemberManagementUnitOfWork } from './infrastructure/persistence/mongo-member-management.unit-of-work.js';
import { MongoMembershipRepository } from './infrastructure/persistence/mongo-membership.repository.js';
import {
  MongoPasswordResetRepository,
  MongoPasswordResetUnitOfWork,
} from './infrastructure/persistence/mongo-password-reset.repository.js';
import { MongoRefreshSessionRepository } from './infrastructure/persistence/mongo-refresh-session.repository.js';
import { MongoSignUpUnitOfWork } from './infrastructure/persistence/mongo-sign-up.unit-of-work.js';
import { MongoUserAccountRepository } from './infrastructure/persistence/mongo-user-account.repository.js';
import { Argon2PasswordHasher } from './infrastructure/security/argon2-password-hasher.js';
import { JwtAccessTokenService } from './infrastructure/security/jwt-access-token.service.js';
import { Sha256OpaqueTokenService } from './infrastructure/security/sha256-opaque-token.service.js';
import { SystemClock } from './infrastructure/system/clock.js';
import { UuidGenerator } from './infrastructure/system/id-generator.js';
import {
  createAuthenticate,
  createOptionalAuthenticate,
} from './presentation/authenticate.js';
import {
  createAuthControllers,
  createInvitationControllers,
  createListMembersController,
  createMemberControllers,
} from './presentation/auth.controller.js';
import {
  createAuthRouter,
  createInvitationRouter,
  createMembersRouter,
} from './presentation/auth.routes.js';

export interface AuthModuleConfig {
  accessTokenSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  invitationTtlHours: number;
  passwordResetTtlMinutes: number;
  webAppUrl: string;
  secureCookies: boolean;
}

export interface AuthModuleDependencies {
  logger: Logger;
  mailSender: MailSender;
  config: AuthModuleConfig;
}

export interface AuthModule {
  authRouter: Router;
  invitationRouter: Router;
  membersRouter: Router;
  /** Request authentication middleware for every protected module. */
  authenticate: RequestHandler;
}

export const createAuthModule = (dependencies: AuthModuleDependencies): AuthModule => {
  const { config, mailSender } = dependencies;

  const userAccounts = new MongoUserAccountRepository();
  const memberships = new MongoMembershipRepository();
  const memberManagement = new MongoMemberManagementUnitOfWork();
  const refreshSessions = new MongoRefreshSessionRepository();
  const invitations = new MongoInvitationRepository();
  const passwordResets = new MongoPasswordResetRepository();
  const signUpUnitOfWork = new MongoSignUpUnitOfWork();
  const acceptInvitationUnitOfWork = new MongoAcceptInvitationUnitOfWork();
  const passwordHasher = new Argon2PasswordHasher();
  const accessTokens = new JwtAccessTokenService({
    secret: config.accessTokenSecret,
    ttlSeconds: config.accessTokenTtlSeconds,
  });
  const opaqueTokens = new Sha256OpaqueTokenService();
  const clock = new SystemClock();
  const ids = new UuidGenerator();

  const issueSession = createSessionIssuer({
    refreshSessions,
    accessTokens,
    opaqueTokens,
    clock,
    ids,
    refreshTokenTtlMs: config.refreshTokenTtlDays * 24 * 60 * 60 * 1_000,
  });

  const authControllers = createAuthControllers({
    signUp: createSignUp({ unitOfWork: signUpUnitOfWork, passwordHasher, issueSession, ids }),
    login: createLogin({ userAccounts, memberships, passwordHasher, issueSession }),
    refreshSession: createRefreshSession({
      refreshSessions,
      userAccounts,
      memberships,
      opaqueTokens,
      clock,
      issueSession,
    }),
    logout: createLogout({ refreshSessions, opaqueTokens, clock }),
    switchOrganization: createSwitchOrganization({
      userAccounts,
      memberships,
      refreshSessions,
      opaqueTokens,
      clock,
      issueSession,
    }),
    getMe: createGetMe({ userAccounts, memberships }),
    requestPasswordReset: createRequestPasswordReset({
      userAccounts,
      passwordResets,
      opaqueTokens,
      mailSender,
      clock,
      resetTokenTtlMs: config.passwordResetTtlMinutes * 60 * 1_000,
      webAppUrl: config.webAppUrl,
    }),
    resetPassword: createResetPassword({
      passwordResets,
      unitOfWork: new MongoPasswordResetUnitOfWork(),
      passwordHasher,
      opaqueTokens,
      clock,
    }),
    acceptInvitation: createAcceptInvitation({
      invitations,
      userAccounts,
      memberships,
      unitOfWork: acceptInvitationUnitOfWork,
      passwordHasher,
      opaqueTokens,
      clock,
      issueSession,
    }),
    cookies: { secure: config.secureCookies },
  });

  const invitationControllers = createInvitationControllers({
    createInvitation: createCreateInvitation({
      invitations,
      userAccounts,
      memberships,
      opaqueTokens,
      mailSender,
      clock,
      invitationTtlMs: config.invitationTtlHours * 60 * 60 * 1_000,
      webAppUrl: config.webAppUrl,
    }),
    resendInvitation: createResendInvitation({
      invitations,
      memberships,
      opaqueTokens,
      mailSender,
      clock,
      invitationTtlMs: config.invitationTtlHours * 60 * 60 * 1_000,
      webAppUrl: config.webAppUrl,
    }),
    revokeInvitation: createRevokeInvitation({ invitations, clock }),
    listInvitations: createListInvitations(invitations),
  });

  const membershipStatus = createCachedMembershipStatusChecker(
    new MongoMembershipStatusChecker(),
    30_000,
  );
  const authenticate = createAuthenticate(accessTokens, membershipStatus);
  const credentialRateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  return {
    authRouter: createAuthRouter({
      authenticate,
      optionalAuthenticate: createOptionalAuthenticate(accessTokens, membershipStatus),
      credentialRateLimiter,
      controllers: authControllers,
    }),
    invitationRouter: createInvitationRouter({
      authenticate,
      controllers: invitationControllers,
    }),
    membersRouter: createMembersRouter({
      authenticate,
      listMembers: createListMembersController(createListMembers(memberships)),
      controllers: createMemberControllers({
        changeMemberRole: createChangeMemberRole({
          memberships,
          memberManagement,
          refreshSessions,
          clock,
        }),
        deactivateMember: createDeactivateMember({
          memberships,
          memberManagement,
          refreshSessions,
          clock,
          onMembershipDeactivated: (membershipId) => membershipStatus.invalidate(membershipId),
        }),
        reactivateMember: createReactivateMember({
          memberships,
          memberManagement,
          refreshSessions,
          clock,
        }),
      }),
    }),
    authenticate,
  };
};
