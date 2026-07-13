import type { IncidentApplicationEvent } from '../../incidents/application/events/incident.events.js';
import type { MailSender } from '../../../shared/mail/mail.port.js';
import type { IncidentTitleDirectory, RecipientDirectory } from './ports/directories.js';
import type {
  NotificationInput,
  NotificationRepository,
} from './ports/notification.repository.js';
import type { Clock } from './ports/system.js';

interface IncidentNotificationHandlerDependencies {
  notifications: NotificationRepository;
  recipients: RecipientDirectory;
  incidentTitles: IncidentTitleDirectory;
  mailSender: MailSender;
  clock: Clock;
  webAppUrl: string;
}

/**
 * Durable consumer of the incidents event stream (the notifications
 * context's inbound adapter). Contract inherited from the outbox: delivery
 * is at-least-once. Row creation and email delivery are separately
 * idempotent — rows are keyed on (eventId, userId); email is tracked per
 * row via emailedAt, so a mail failure throws, the outbox retries, and the
 * retry finds the still-unemailed rows instead of skipping them.
 */
export const createIncidentNotificationHandler =
  (dependencies: IncidentNotificationHandlerDependencies) =>
  async (event: IncidentApplicationEvent): Promise<void> => {
    const inputs = await buildNotifications(event, dependencies.incidentTitles);
    if (inputs.length === 0) return;

    await dependencies.notifications.createMany(inputs);

    for (const notification of await dependencies.notifications.listUnemailedForEvent(
      event.eventId,
    )) {
      const recipient = await dependencies.recipients.findRecipient(notification.userId);
      if (!recipient) {
        // No deliverable address; stamp it so retries do not spin forever.
        await dependencies.notifications.markEmailed(notification.id, dependencies.clock.now());
        continue;
      }

      await dependencies.mailSender.sendNotification({
        to: recipient.email,
        subject: notification.message,
        body: `${notification.message}\n${dependencies.webAppUrl}/incidents/${notification.incidentId}`,
      });
      await dependencies.notifications.markEmailed(notification.id, dependencies.clock.now());
    }
  };

const buildNotifications = async (
  event: IncidentApplicationEvent,
  incidentTitles: IncidentTitleDirectory,
): Promise<NotificationInput[]> => {
  const base = (userId: string, type: NotificationInput['type'], message: string) => ({
    eventId: event.eventId,
    userId,
    organizationId: event.data.organizationId,
    type,
    incidentId: event.data.incidentId,
    actorId: event.data.actorId,
    message,
  });
  const title = async () =>
    (await incidentTitles.getTitle(event.data.incidentId)) ?? 'an incident';

  switch (event.type) {
    case 'incident.assigned': {
      const { assigneeId, actorId } = event.data;
      // Unassignments and self-assignments notify nobody.
      if (!assigneeId || assigneeId === actorId) return [];
      return [
        base(assigneeId, 'incident_assigned', `You were assigned "${await title()}"`),
      ];
    }
    case 'incident.comment-added': {
      const mentioned = event.data.mentions.filter((userId) => userId !== event.data.actorId);
      if (mentioned.length === 0) return [];
      const message = `You were mentioned on "${await title()}"`;
      return mentioned.map((userId) => base(userId, 'mention', message));
    }
    case 'task.created':
    case 'task.assigned': {
      const { assigneeId, actorId } = event.data;
      if (!assigneeId || assigneeId === actorId) return [];
      return [
        base(assigneeId, 'task_assigned', `You were assigned a task on "${await title()}"`),
      ];
    }
    default:
      return [];
  }
};

export type IncidentNotificationHandler = ReturnType<typeof createIncidentNotificationHandler>;
