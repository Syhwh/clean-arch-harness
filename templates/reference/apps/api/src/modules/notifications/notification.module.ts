import { Router, type RequestHandler } from 'express';
import type { MailSender } from '../../shared/mail/mail.port.js';
import { createIncidentNotificationHandler } from './application/incident-notification.handler.js';
import {
  MongoIncidentTitleDirectory,
  MongoRecipientDirectory,
} from './infrastructure/directories/mongo-directories.js';
import { MongoNotificationRepository } from './infrastructure/persistence/mongo-notification.repository.js';
import { createNotificationControllers } from './presentation/notification.controller.js';

export interface NotificationModuleDependencies {
  authenticate: RequestHandler;
  mailSender: MailSender;
  webAppUrl: string;
}

export interface NotificationModule {
  router: Router;
  /** Registered with the incidents module's outbox processor. */
  incidentEventHandler: ReturnType<typeof createIncidentNotificationHandler>;
}

export const createNotificationModule = (
  dependencies: NotificationModuleDependencies,
): NotificationModule => {
  const notifications = new MongoNotificationRepository();

  const controllers = createNotificationControllers(notifications, { now: () => new Date() });
  const router = Router();
  router.use(dependencies.authenticate);
  router.get('/', controllers.list);
  router.post('/read', controllers.markRead);

  return {
    router,
    incidentEventHandler: createIncidentNotificationHandler({
      notifications,
      recipients: new MongoRecipientDirectory(),
      incidentTitles: new MongoIncidentTitleDirectory(),
      mailSender: dependencies.mailSender,
      clock: { now: () => new Date() },
      webAppUrl: dependencies.webAppUrl,
    }),
  };
};
