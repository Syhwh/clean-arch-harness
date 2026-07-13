import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import {
  assertTransactionSupport,
  connectDatabase,
  disconnectDatabase,
} from './infrastructure/database/connect.js';
import { createAuthModule } from './modules/auth/auth.module.js';
import { createIncidentModule } from './modules/incidents/incident.module.js';
import { createNotificationModule } from './modules/notifications/notification.module.js';
import { logger } from './shared/logger/logger.js';
import { LoggerMailSender } from './shared/mail/logger-mail-sender.js';
import { SmtpMailSender } from './shared/mail/smtp-mail-sender.js';

const FORCE_EXIT_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  await connectDatabase();
  await assertTransactionSupport();

  // env.ts fails the boot before this point if production still uses 'log'.
  const mailSender =
    env.MAIL_TRANSPORT === 'smtp' && env.SMTP_URL
      ? SmtpMailSender.fromUrl(env.SMTP_URL, env.MAIL_FROM)
      : new LoggerMailSender(logger);

  const authModule = createAuthModule({
    logger,
    mailSender,
    config: {
      accessTokenSecret: env.JWT_ACCESS_SECRET,
      accessTokenTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      invitationTtlHours: env.INVITATION_TTL_HOURS,
      passwordResetTtlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
      webAppUrl: env.WEB_APP_URL,
      secureCookies: env.NODE_ENV === 'production',
    },
  });

  const notificationModule = createNotificationModule({
    authenticate: authModule.authenticate,
    mailSender,
    webAppUrl: env.WEB_APP_URL,
  });

  const incidentModule = createIncidentModule({
    logger,
    authenticate: authModule.authenticate,
    additionalEventHandlers: [notificationModule.incidentEventHandler],
    outbox: {
      pollIntervalMs: env.OUTBOX_POLL_INTERVAL_MS,
      batchSize: env.OUTBOX_BATCH_SIZE,
      lockTimeoutMs: env.OUTBOX_LOCK_TIMEOUT_MS,
      maxAttempts: env.OUTBOX_MAX_ATTEMPTS,
    },
  });
  incidentModule.startEventProcessor();

  const server = createServer(
    createApp({
      incidentRouter: incidentModule.router,
      taskRouter: incidentModule.taskRouter,
      authRouter: authModule.authRouter,
      invitationRouter: authModule.invitationRouter,
      membersRouter: authModule.membersRouter,
      notificationsRouter: notificationModule.router,
    }),
  );
  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'IncidentFlow API listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown started');

    // server.close waits for keep-alive connections; never wait forever.
    const forceExit = setTimeout(() => {
      logger.error({ timeoutMs: FORCE_EXIT_TIMEOUT_MS }, 'Forcing exit after shutdown timeout');
      process.exit(1);
    }, FORCE_EXIT_TIMEOUT_MS);
    forceExit.unref();

    server.close(async (serverError) => {
      if (serverError) {
        logger.error({ err: serverError }, 'HTTP server failed to close cleanly');
        process.exitCode = 1;
      }

      await incidentModule.stopEventProcessor();
      await disconnectDatabase();
      logger.info('Graceful shutdown completed');
    });
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'API failed to start');
  process.exitCode = 1;
});
