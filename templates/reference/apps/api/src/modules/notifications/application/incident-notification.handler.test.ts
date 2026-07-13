import { describe, expect, it, vi } from 'vitest';
import { createIncidentNotificationHandler } from './incident-notification.handler.js';
import type { MailSender } from '../../../shared/mail/mail.port.js';
import type {
  NotificationInput,
  NotificationRepository,
  PendingEmailNotification,
} from './ports/notification.repository.js';
import type {
  IncidentAssignedEvent,
  IncidentCommentAddedEvent,
} from '../../incidents/application/events/incident.events.js';

type StoredNotification = NotificationInput & { id: string; emailedAt: Date | null };

class FakeNotifications implements NotificationRepository {
  stored: StoredNotification[] = [];
  #counter = 0;

  async createMany(notifications: NotificationInput[]) {
    for (const candidate of notifications) {
      const exists = this.stored.some(
        (existing) =>
          existing.eventId === candidate.eventId && existing.userId === candidate.userId,
      );
      if (!exists) {
        this.#counter += 1;
        this.stored.push({ ...candidate, id: `n-${this.#counter}`, emailedAt: null });
      }
    }
  }

  async listUnemailedForEvent(eventId: string): Promise<PendingEmailNotification[]> {
    return this.stored
      .filter((notification) => notification.eventId === eventId && !notification.emailedAt)
      .map((notification) => ({
        id: notification.id,
        eventId: notification.eventId,
        userId: notification.userId,
        organizationId: notification.organizationId,
        type: notification.type,
        incidentId: notification.incidentId,
        actorId: notification.actorId,
        message: notification.message,
      }));
  }

  async markEmailed(notificationId: string, emailedAt: Date) {
    const row = this.stored.find(
      (candidate) => candidate.id === notificationId && candidate.emailedAt === null,
    );
    if (!row) return false;
    row.emailedAt = emailedAt;
    return true;
  }

  async listForUser() {
    return [];
  }

  async countUnread() {
    return 0;
  }

  async markRead() {
    // not exercised here
  }
}

const assignedEvent = (assigneeId: string | null, actorId = 'user-admin'): IncidentAssignedEvent => ({
  eventId: 'event-1',
  type: 'incident.assigned',
  schemaVersion: 1,
  occurredAt: new Date('2026-02-01T00:00:00Z'),
  data: {
    incidentId: 'incident-1',
    organizationId: 'organization-1',
    actorId,
    previousAssigneeId: null,
    assigneeId,
    status: 'open',
  },
});

const commentEvent = (mentions: string[]): IncidentCommentAddedEvent => ({
  eventId: 'event-3',
  type: 'incident.comment-added',
  schemaVersion: 1,
  occurredAt: new Date('2026-02-01T00:00:00Z'),
  data: {
    incidentId: 'incident-1',
    organizationId: 'organization-1',
    actorId: 'user-author',
    commentId: 'comment-1',
    mentions,
  },
});

const setup = () => {
  const notifications = new FakeNotifications();
  const mailSender: MailSender = {
    sendInvitation: vi.fn(),
    sendPasswordReset: vi.fn(),
    sendNotification: vi.fn().mockResolvedValue(undefined),
  };
  const handler = createIncidentNotificationHandler({
    notifications,
    recipients: {
      findRecipient: async (userId) => ({
        email: `${userId}@example.com`,
        displayName: userId,
      }),
    },
    incidentTitles: { getTitle: async () => 'Checkout API latency' },
    mailSender,
    clock: { now: () => new Date('2026-02-01T00:00:05Z') },
    webAppUrl: 'http://localhost:5173',
  });
  return { handler, notifications, mailSender };
};

describe('incident notification handler', () => {
  it('notifies and mails the assignee once, stamping delivery', async () => {
    const { handler, notifications, mailSender } = setup();

    await handler(assignedEvent('user-responder'));

    expect(notifications.stored).toEqual([
      expect.objectContaining({
        eventId: 'event-1',
        userId: 'user-responder',
        type: 'incident_assigned',
        emailedAt: new Date('2026-02-01T00:00:05Z'),
      }),
    ]);
    expect(mailSender.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user-responder@example.com',
        body: expect.stringContaining('/incidents/incident-1'),
      }),
    );
  });

  it('is idempotent under redelivery — one row, one mail', async () => {
    const { handler, notifications, mailSender } = setup();

    await handler(assignedEvent('user-responder'));
    await handler(assignedEvent('user-responder'));

    expect(notifications.stored).toHaveLength(1);
    expect(mailSender.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('a failed mail is retried on redelivery instead of being lost', async () => {
    const { handler, notifications, mailSender } = setup();
    vi.mocked(mailSender.sendNotification).mockRejectedValueOnce(new Error('smtp down'));

    // First delivery: the row persists, the mail fails, the handler throws
    // so the outbox will retry.
    await expect(handler(assignedEvent('user-responder'))).rejects.toThrow('smtp down');
    expect(notifications.stored[0]?.emailedAt).toBeNull();

    // Retry: the still-unemailed row is found and the mail goes out once.
    await handler(assignedEvent('user-responder'));
    expect(notifications.stored).toHaveLength(1);
    expect(notifications.stored[0]?.emailedAt).not.toBeNull();
    expect(mailSender.sendNotification).toHaveBeenCalledTimes(2);
  });

  it('mails each mentioned user except the author, resuming mid-batch on retry', async () => {
    const { handler, notifications, mailSender } = setup();
    vi.mocked(mailSender.sendNotification)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('smtp blip'));

    await expect(handler(commentEvent(['user-author', 'user-a', 'user-b']))).rejects.toThrow(
      'smtp blip',
    );
    // user-a was mailed and stamped; user-b was not.
    const stamped = notifications.stored.filter((row) => row.emailedAt !== null);
    expect(stamped.map((row) => row.userId)).toEqual(['user-a']);

    await handler(commentEvent(['user-author', 'user-a', 'user-b']));
    expect(mailSender.sendNotification).toHaveBeenCalledTimes(3);
    expect(
      vi.mocked(mailSender.sendNotification).mock.calls.map(([mail]) => mail.to),
    ).toEqual(['user-a@example.com', 'user-b@example.com', 'user-b@example.com']);
  });

  it('stays silent for self-assignments and unassignments', async () => {
    const { handler, notifications } = setup();

    await handler(assignedEvent('user-admin', 'user-admin'));
    await handler(assignedEvent(null));

    expect(notifications.stored).toHaveLength(0);
  });

  it('ignores event types it has no interest in', async () => {
    const { handler, notifications } = setup();

    await handler({
      eventId: 'event-2',
      type: 'incident.reported',
      schemaVersion: 1,
      occurredAt: new Date('2026-02-01T00:00:00Z'),
      data: {
        incidentId: 'incident-1',
        organizationId: 'organization-1',
        actorId: 'user-admin',
        severity: 'high',
        initialStatus: 'open',
      },
    });

    expect(notifications.stored).toHaveLength(0);
  });
});
