import { Router, type RequestHandler } from 'express';
import type {
  AuthControllers,
  InvitationControllers,
  MemberControllers,
} from './auth.controller.js';
import { translateAuthErrors } from './auth-error.translator.js';

export interface AuthRouterDependencies {
  authenticate: RequestHandler;
  optionalAuthenticate: RequestHandler;
  /** Stricter limiter for credential endpoints; injectable so tests pass a no-op. */
  credentialRateLimiter: RequestHandler;
  controllers: AuthControllers;
}

export const createAuthRouter = (deps: AuthRouterDependencies) => {
  const router = Router();

  router.post('/signup', deps.credentialRateLimiter, deps.controllers.signUp);
  router.post('/login', deps.credentialRateLimiter, deps.controllers.login);
  router.post('/refresh', deps.controllers.refresh);
  router.post('/logout', deps.controllers.logout);
  router.post('/forgot-password', deps.credentialRateLimiter, deps.controllers.forgotPassword);
  router.post('/reset-password', deps.credentialRateLimiter, deps.controllers.resetPassword);
  router.post(
    '/accept-invitation',
    deps.credentialRateLimiter,
    deps.optionalAuthenticate,
    deps.controllers.acceptInvitation,
  );
  router.get('/me', deps.authenticate, deps.controllers.me);
  router.post('/switch-organization', deps.authenticate, deps.controllers.switchOrganization);
  router.use(translateAuthErrors);

  return router;
};

export const createMembersRouter = (deps: {
  authenticate: RequestHandler;
  listMembers: RequestHandler;
  controllers: MemberControllers;
}) => {
  const router = Router();

  router.use(deps.authenticate);
  router.get('/', deps.listMembers);
  router.patch('/:userId', deps.controllers.changeRole);
  router.post('/:userId/deactivate', deps.controllers.deactivate);
  router.post('/:userId/reactivate', deps.controllers.reactivate);
  router.use(translateAuthErrors);

  return router;
};

export interface InvitationRouterDependencies {
  authenticate: RequestHandler;
  controllers: InvitationControllers;
}

export const createInvitationRouter = (deps: InvitationRouterDependencies) => {
  const router = Router();

  router.use(deps.authenticate);
  router.post('/', deps.controllers.create);
  router.get('/', deps.controllers.list);
  router.post('/:id/resend', deps.controllers.resend);
  router.post('/:id/revoke', deps.controllers.revoke);
  router.use(translateAuthErrors);

  return router;
};
