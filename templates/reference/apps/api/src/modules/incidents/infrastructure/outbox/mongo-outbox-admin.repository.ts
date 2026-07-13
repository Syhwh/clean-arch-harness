import { OutboxEventModel } from './outbox-event.model.js';

export interface DeadOutboxEvent {
  eventId: string;
  type: string;
  aggregateId: string;
  attempts: number;
  lastError: string | null;
  occurredAt: Date;
}

export interface OutboxQueueDepth {
  pending: number;
  processing: number;
  dead: number;
  /** Seconds the oldest pending event has been deliverable; 0 when none. */
  oldestPendingAgeSeconds: number;
}

/** Operational access to the outbox: dead-letter visibility, replay, gauges. */
export class MongoOutboxAdminRepository {
  async listDead(organizationId: string, limit = 50): Promise<DeadOutboxEvent[]> {
    const records = await OutboxEventModel.find({ status: 'dead', organizationId })
      .sort({ occurredAt: 1 })
      .limit(limit)
      .lean()
      .exec();

    return records.map((record) => ({
      eventId: record.eventId,
      type: record.type,
      aggregateId: record.aggregateId,
      attempts: record.attempts,
      lastError: record.lastError ?? null,
      occurredAt: record.occurredAt,
    }));
  }

  /** Resets a dead event to pending with a fresh attempt budget. */
  async replay(organizationId: string, eventId: string, now: Date): Promise<boolean> {
    const result = await OutboxEventModel.updateOne(
      { eventId, organizationId, status: 'dead' },
      {
        $set: { status: 'pending', attempts: 0, availableAt: now },
        $unset: { lastError: 1, lockedAt: 1, lockId: 1 },
      },
    ).exec();
    return result.modifiedCount === 1;
  }

  async queueDepth(): Promise<OutboxQueueDepth> {
    const [pending, processing, dead, oldestPending] = await Promise.all([
      OutboxEventModel.countDocuments({ status: 'pending' }).exec(),
      OutboxEventModel.countDocuments({ status: 'processing' }).exec(),
      OutboxEventModel.countDocuments({ status: 'dead' }).exec(),
      OutboxEventModel.findOne({ status: 'pending' })
        .sort({ availableAt: 1 })
        .select('availableAt')
        .lean()
        .exec(),
    ]);

    const oldestPendingAgeSeconds = oldestPending
      ? Math.max(0, (Date.now() - oldestPending.availableAt.getTime()) / 1_000)
      : 0;

    return { pending, processing, dead, oldestPendingAgeSeconds };
  }
}
