import cookieParser from 'cookie-parser';
import express, { type RequestHandler } from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { authSessionResponseSchema } from '@incidentflow/contracts';
import { errorHandler } from '../../../shared/http/error-handler.js';
import {
  InvalidCredentialsError,
  InvitationManagementForbiddenError,
} from '../application/errors/auth.errors.js';
import type { IssuedSession } from '../application/session/session-issuer.js';
import {
  createAuthControllers,
  createInvitationControllers,
} from './auth.controller.js';
import { createAuthRouter, createInvitationRouter } from './auth.routes.js';
import { REFRESH_COOKIE_NAME } from './refresh-cookie.js';

const issuedSession: IssuedSession = {
  accessToken: 'access-token',
  accessTokenExpiresInSeconds: 900,
  refreshToken: 'refresh-token',
  refreshTokenExpiresAt: new Date('2026-02-01T00:00:00Z'),
  user: { id: 'user-1', email: 'admin@example.com', displayName: 'Alex Admin' },
  activeOrganization: {
    membershipId: 'membership-1',
    organizationId: 'organization-1',
    organizationName: 'Acme Reliability',
    role: 'organization_admin',
  },
  memberships: [
    {
      membershipId: 'membership-1',
      organizationId: 'organization-1',
      organizationName: 'Acme Reliability',
      role: 'organization_admin',
    },
  ],
};

const passthrough: RequestHandler = (_request, _response, next) => next();

const fakeAuthenticate =
  (role: 'organization_admin' | 'responder' = 'organization_admin'): RequestHandler =>
  (request, _response, next) => {
    request.auth = {
      userId: new Types.ObjectId(),
      organizationId: new Types.ObjectId(),
      membershipId: new Types.ObjectId(),
      role,
    };
    next();
  };

const buildApp = (overrides: Record<string, ReturnType<typeof vi.fn>> = {}, role?: 'responder') => {
  const useCases = {
    signUp: overrides.signUp ?? vi.fn().mockResolvedValue(issuedSession),
    login: overrides.login ?? vi.fn().mockResolvedValue(issuedSession),
    refreshSession: overrides.refreshSession ?? vi.fn().mockResolvedValue(issuedSession),
    logout: overrides.logout ?? vi.fn().mockResolvedValue(undefined),
    switchOrganization: overrides.switchOrganization ?? vi.fn().mockResolvedValue(issuedSession),
    getMe: overrides.getMe ?? vi.fn(),
    requestPasswordReset: overrides.requestPasswordReset ?? vi.fn().mockResolvedValue(undefined),
    resetPassword: overrides.resetPassword ?? vi.fn().mockResolvedValue(undefined),
    acceptInvitation:
      overrides.acceptInvitation ??
      vi.fn().mockResolvedValue({ membership: issuedSession.activeOrganization, session: null }),
    createInvitation:
      overrides.createInvitation ??
      vi.fn().mockRejectedValue(new InvitationManagementForbiddenError()),
    resendInvitation:
      overrides.resendInvitation ??
      vi.fn().mockRejectedValue(new InvitationManagementForbiddenError()),
    revokeInvitation: overrides.revokeInvitation ?? vi.fn(),
    listInvitations: overrides.listInvitations ?? vi.fn().mockResolvedValue([]),
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api/auth',
    createAuthRouter({
      authenticate: fakeAuthenticate(role),
      optionalAuthenticate: passthrough,
      credentialRateLimiter: passthrough,
      controllers: createAuthControllers({ ...useCases, cookies: { secure: false } }),
    }),
  );
  app.use(
    '/api/invitations',
    createInvitationRouter({
      authenticate: fakeAuthenticate(role),
      controllers: createInvitationControllers(useCases),
    }),
  );
  app.use(errorHandler);

  return { app, useCases };
};

describe('auth HTTP boundary', () => {
  it('signs up: 201, session contract, httpOnly refresh cookie scoped to /api/auth', async () => {
    const { app } = buildApp();

    const response = await request(app).post('/api/auth/signup').send({
      email: 'admin@example.com',
      password: 'long-enough-password',
      displayName: 'Alex Admin',
      organizationName: 'Acme Reliability',
    });

    expect(response.status).toBe(201);
    expect(() => authSessionResponseSchema.parse(response.body)).not.toThrow();
    expect(JSON.stringify(response.body)).not.toContain('refresh-token');

    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain(`${REFRESH_COOKIE_NAME}=refresh-token`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth');
    expect(cookie).toContain('SameSite=Strict');
  });

  it('rejects weak signup bodies with 400 before any use case runs', async () => {
    const { app, useCases } = buildApp();

    const response = await request(app).post('/api/auth/signup').send({
      email: 'not-an-email',
      password: 'short',
      displayName: '',
      organizationName: 'A',
    });

    expect(response.status).toBe(400);
    expect(useCases.signUp).not.toHaveBeenCalled();
  });

  it('maps invalid credentials to 401', async () => {
    const { app } = buildApp({
      login: vi.fn().mockRejectedValue(new InvalidCredentialsError()),
    });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'wrong-password' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('refuses to refresh without the cookie', async () => {
    const { app, useCases } = buildApp();

    const response = await request(app).post('/api/auth/refresh');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_REFRESH_INVALID');
    expect(useCases.refreshSession).not.toHaveBeenCalled();
  });

  it('refreshes from the cookie and rotates it', async () => {
    const { app, useCases } = buildApp();

    const response = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=old-token`);

    expect(response.status).toBe(200);
    expect(useCases.refreshSession).toHaveBeenCalledWith({ refreshToken: 'old-token' });
    expect(response.headers['set-cookie']?.[0]).toContain(
      `${REFRESH_COOKIE_NAME}=refresh-token`,
    );
  });

  it('logs out idempotently and clears the cookie', async () => {
    const { app } = buildApp();

    const response = await request(app).post('/api/auth/logout');

    expect(response.status).toBe(204);
    expect(response.headers['set-cookie']?.[0]).toContain(`${REFRESH_COOKIE_NAME}=;`);
  });

  it('forbids non-admins from creating invitations', async () => {
    const { app } = buildApp({}, 'responder');

    const response = await request(app)
      .post('/api/invitations')
      .send({ email: 'new@example.com', role: 'viewer' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INVITATION_MANAGEMENT_FORBIDDEN');
  });
});
