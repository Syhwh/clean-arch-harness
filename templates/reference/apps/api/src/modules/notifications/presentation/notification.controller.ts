import type { Request } from 'express';
import type { NotificationListResponse } from '@incidentflow/contracts';
import { markNotificationsReadRequestSchema } from '@incidentflow/contracts';
import type { NotificationRepository } from '../application/ports/notification.repository.js';
import type { Clock } from '../application/ports/system.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';

const LIST_LIMIT = 50;

const requireAuth = (request: Request): NonNullable<Request['auth']> => {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  return request.auth;
};

export const createNotificationControllers = (
  notifications: NotificationRepository,
  clock: Clock,
) => ({
  list: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const userId = auth.userId.toString();
    const organizationId = auth.organizationId.toString();

    const [items, unreadCount] = await Promise.all([
      notifications.listForUser(userId, organizationId, LIST_LIMIT),
      notifications.countUnread(userId, organizationId),
    ]);

    const payload: NotificationListResponse = {
      unreadCount,
      items: items.map((item) => ({
        ...item,
        readAt: item.readAt?.toISOString() ?? null,
        createdAt: item.createdAt.toISOString(),
      })),
    };
    response.status(200).json(payload);
  }),

  markRead: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = markNotificationsReadRequestSchema.parse(request.body ?? {});

    await notifications.markRead(
      auth.userId.toString(),
      auth.organizationId.toString(),
      clock.now(),
      body.ids,
    );
    response.status(204).end();
  }),
});

export type NotificationControllers = ReturnType<typeof createNotificationControllers>;
