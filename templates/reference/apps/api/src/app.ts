import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Router } from 'express';
import { env } from './config/env.js';
import { healthRouter } from './modules/health/health.routes.js';
import { errorHandler } from './shared/http/error-handler.js';
import { notFoundHandler } from './shared/http/not-found.js';
import { logger } from './shared/logger/logger.js';
import { countHttpRequests, createMetricsHandler } from './shared/metrics/metrics.js';

export interface AppDependencies {
  incidentRouter: Router;
  authRouter?: Router;
  invitationRouter?: Router;
  membersRouter?: Router;
  notificationsRouter?: Router;
  taskRouter?: Router;
}

export function createApp(dependencies: AppDependencies) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      genReqId(request, response) {
        const incomingId = request.headers['x-request-id'];
        const requestId = typeof incomingId === 'string' ? incomingId : randomUUID();
        response.setHeader('x-request-id', requestId);
        return requestId;
      },
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );

  app.use(countHttpRequests);

  app.use('/health', healthRouter);
  app.get('/metrics', createMetricsHandler(env.METRICS_TOKEN));
  if (dependencies.authRouter) app.use('/api/auth', dependencies.authRouter);
  if (dependencies.invitationRouter) app.use('/api/invitations', dependencies.invitationRouter);
  if (dependencies.membersRouter) app.use('/api/members', dependencies.membersRouter);
  if (dependencies.notificationsRouter) {
    app.use('/api/notifications', dependencies.notificationsRouter);
  }
  app.use('/api/incidents', dependencies.incidentRouter);
  if (dependencies.taskRouter) app.use('/api/tasks', dependencies.taskRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
