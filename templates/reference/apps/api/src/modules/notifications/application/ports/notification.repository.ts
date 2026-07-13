export type NotificationType = 'mention' | 'incident_assigned' | 'task_assigned';

export interface NotificationInput {
  eventId: string;
  userId: string;
  organizationId: string;
  type: NotificationType;
  incidentId: string;
  actorId: string;
  message: string;
}

export interface NotificationView {
  id: string;
  type: NotificationType;
  incidentId: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface PendingEmailNotification extends NotificationInput {
  id: string;
}

export interface NotificationRepository {
  /**
   * Idempotent: a notification is keyed by (eventId, userId), so redelivery
   * of the same event inserts nothing new.
   */
  createMany(notifications: NotificationInput[]): Promise<void>;
  /**
   * Rows for this event whose email has not been sent yet. Row existence and
   * email delivery are separate states: a handler retry after a mail failure
   * finds the row again here, so the email is not lost.
   */
  listUnemailedForEvent(eventId: string): Promise<PendingEmailNotification[]>;
  /** Guarded on not-yet-emailed so a raced duplicate send is stamped once. */
  markEmailed(notificationId: string, emailedAt: Date): Promise<boolean>;
  listForUser(userId: string, organizationId: string, limit: number): Promise<NotificationView[]>;
  countUnread(userId: string, organizationId: string): Promise<number>;
  /** ids omitted → everything unread for the user in the organization. */
  markRead(userId: string, organizationId: string, readAt: Date, ids?: string[]): Promise<void>;
}
