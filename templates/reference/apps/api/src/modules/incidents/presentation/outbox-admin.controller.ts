import type { Request, RequestHandler } from 'express';
import type { MongoOutboxAdminRepository } from '../infrastructure/outbox/mongo-outbox-admin.repository.js';
import type { Clock } from '../application/ports/system.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';

const requireAuth = (request: Request): NonNullable<Request['auth']> => {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  return request.auth;
};

export const createListDeadEventsController = (
  outboxAdmin: MongoOutboxAdminRepository,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const events = await outboxAdmin.listDead(auth.organizationId.toString());

    response.status(200).json({
      items: events.map((event) => ({
        ...event,
        occurredAt: event.occurredAt.toISOString(),
      })),
    });
  });

export const createReplayDeadEventController = (
  outboxAdmin: MongoOutboxAdminRepository,
  clock: Clock,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const eventId = typeof request.params.eventId === 'string' ? request.params.eventId : '';

    const replayed = await outboxAdmin.replay(auth.organizationId.toString(), eventId, clock.now());
    if (!replayed) {
      throw new AppError(404, 'DEAD_EVENT_NOT_FOUND', 'No dead event with this id exists.');
    }

    response.status(202).json({ eventId, status: 'pending' });
  });
