import { Types } from 'mongoose';
import { beforeEach, expect, it } from 'vitest';
import { NotificationModel } from './persistence/notification.model.js';
import { RefreshSessionModel } from '../../auth/infrastructure/persistence/refresh-session.model.js';
import {
  clearCollections,
  connectIntegrationDb,
  describeIntegration,
} from '../../../test-support/mongo-itest.js';

describeIntegration('notification & session indexes (Mongo)', () => {
  connectIntegrationDb();

  beforeEach(async () => {
    await clearCollections('notifications', 'refreshsessions');
  });

  it('(eventId, userId) is unique so at-least-once delivery cannot duplicate', async () => {
    await NotificationModel.syncIndexes();
    const userId = new Types.ObjectId();
    const base = {
      eventId: 'event-1',
      userId,
      organizationId: new Types.ObjectId(),
      type: 'incident_assigned' as const,
      incidentId: new Types.ObjectId(),
      actorId: new Types.ObjectId(),
      message: 'You were assigned an incident',
    };

    await NotificationModel.create(base);
    await expect(NotificationModel.create(base)).rejects.toThrow();
    // A different user for the same event is allowed.
    await expect(
      NotificationModel.create({ ...base, userId: new Types.ObjectId() }),
    ).resolves.toBeTruthy();
  });

  it('refresh sessions carry a TTL index on expiresAt and a unique tokenHash', async () => {
    await RefreshSessionModel.syncIndexes();
    const indexes = await RefreshSessionModel.collection.indexes();

    const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined);
    expect(ttl?.key).toMatchObject({ expiresAt: 1 });

    const unique = indexes.find((index) => index.unique && 'tokenHash' in (index.key ?? {}));
    expect(unique).toBeTruthy();
  });
});
