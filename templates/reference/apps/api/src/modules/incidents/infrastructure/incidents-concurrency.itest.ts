import { Types } from 'mongoose';
import { beforeEach, expect, it } from 'vitest';
import type { Logger } from 'pino';
import type { Incident } from '../domain/incident.entity.js';
import { createIncidentReportedEvent } from '../application/events/incident.events.js';
import { transitionIncident } from '../domain/incident.lifecycle.js';
import { IncidentConcurrencyError } from '../application/errors/incident.errors.js';
import { ArchivedIncidentError } from '../domain/incident.lifecycle.js';
import { createIncidentStatusChangedEvent } from '../application/events/incident.events.js';
import { IncidentModel } from './persistence/incident.model.js';
import { MongoIncidentReportUnitOfWork } from './persistence/mongo-incident-report.unit-of-work.js';
import { MongoIncidentTransitionUnitOfWork } from './persistence/mongo-incident-transition.unit-of-work.js';
import { MongoIncidentCommentUnitOfWork } from './persistence/mongo-incident-comment.unit-of-work.js';
import { MongoIncidentRepository } from './persistence/mongo-incident.repository.js';
import { OutboxEventModel } from './outbox/outbox-event.model.js';
import { IncidentOutboxProcessor } from './outbox/incident-outbox-processor.js';
import {
  clearCollections,
  connectIntegrationDb,
  describeIntegration,
} from '../../../test-support/mongo-itest.js';

const clock = { now: () => new Date() };
const ids = { next: () => new Types.ObjectId().toString() };
const silentLogger = { info() {}, warn() {}, error() {} } as unknown as Logger;

const reportIncident = async (): Promise<{ id: string; organizationId: string }> => {
  const organizationId = new Types.ObjectId().toString();
  const report = new MongoIncidentReportUnitOfWork();
  const created: Incident = await report.commitReport({
    incident: {
      organizationId,
      title: 'Checkout latency',
      description: 'P95 over objective.',
      severity: 'high',
      affectedService: 'checkout',
      assigneeId: null,
      createdBy: new Types.ObjectId().toString(),
    },
    buildEvent: (incident: Incident) =>
      createIncidentReportedEvent(
        {
          incidentId: incident.id,
          organizationId: incident.organizationId,
          actorId: incident.createdBy,
          severity: incident.severity,
          initialStatus: incident.status,
        },
        clock,
        ids,
      ),
  });
  return { id: created.id, organizationId };
};

describeIntegration('incidents concurrency (Mongo)', () => {
  connectIntegrationDb();

  beforeEach(async () => {
    await clearCollections('incidents', 'outboxevents', 'incidentcomments');
  });

  it('report commits the incident and its outbox event atomically', async () => {
    const { id, organizationId } = await reportIncident();

    const incident = await IncidentModel.findById(id).lean().exec();
    const events = await OutboxEventModel.find({ aggregateId: id }).lean().exec();

    expect(incident).not.toBeNull();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'incident.reported', status: 'pending' });
    expect(organizationId).toBe(incident?.organizationId.toString());
  });

  it('optimistic concurrency: a stale version conflicts instead of clobbering', async () => {
    const { id, organizationId } = await reportIncident();
    const repo = new MongoIncidentRepository();
    const transition = new MongoIncidentTransitionUnitOfWork();

    const loaded = await repo.findById(id, organizationId);
    const changed = transitionIncident(loaded!, 'investigating');
    const event = createIncidentStatusChangedEvent(
      {
        incidentId: id,
        organizationId,
        actorId: loaded!.createdBy,
        previousStatus: 'open',
        newStatus: 'investigating',
      },
      clock,
      ids,
    );

    await transition.commitTransition({
      incident: changed,
      expectedVersion: loaded!.version,
      previousStatus: 'open',
      event,
    });

    // Replaying the same expected version is a lost update — it must conflict.
    await expect(
      transition.commitTransition({
        incident: changed,
        expectedVersion: loaded!.version,
        previousStatus: 'open',
        event,
      }),
    ).rejects.toBeInstanceOf(IncidentConcurrencyError);
  });

  it('archived incidents reject child writes inside the transaction', async () => {
    const { id, organizationId } = await reportIncident();
    await IncidentModel.updateOne({ _id: id }, { $set: { archivedAt: new Date() } }).exec();

    const comments = new MongoIncidentCommentUnitOfWork();
    await expect(
      comments.commitComment({
        comment: {
          incidentId: id,
          organizationId,
          authorId: new Types.ObjectId().toString(),
          body: 'Should be rejected — incident is archived.',
          mentions: [],
        },
        buildEvent: () => {
          throw new Error('buildEvent should not run for a rejected write');
        },
      }),
    ).rejects.toBeInstanceOf(ArchivedIncidentError);

    const commentCount = await OutboxEventModel.countDocuments({
      aggregateId: id,
      type: 'incident.comment-added',
    });
    expect(commentCount).toBe(0);
  });

  it('the outbox processor reclaims an event whose worker lock went stale', async () => {
    const { id, organizationId } = await reportIncident();
    // Simulate a crashed worker: the event is stuck in processing with an old lock.
    await OutboxEventModel.updateOne(
      { aggregateId: id },
      {
        $set: {
          status: 'processing',
          lockedAt: new Date(Date.now() - 120_000),
          lockId: 'crashed-worker',
        },
      },
    ).exec();

    const delivered: string[] = [];
    const processor = new IncidentOutboxProcessor(
      [async (event) => void delivered.push(event.type)],
      { now: () => new Date() },
      silentLogger,
      { pollIntervalMs: 1_000, batchSize: 10, lockTimeoutMs: 30_000, maxAttempts: 5 },
    );

    await processor.runOnce();

    expect(delivered).toContain('incident.reported');
    const event = await OutboxEventModel.findOne({ aggregateId: id }).lean().exec();
    expect(event?.status).toBe('published');
    expect(organizationId).toBeTruthy();
  });

  it('the outbox unique index rejects a duplicate eventId', async () => {
    await OutboxEventModel.syncIndexes();
    const base = {
      eventId: 'dup-event',
      type: 'incident.reported',
      schemaVersion: 1,
      aggregateType: 'incident',
      aggregateId: new Types.ObjectId().toString(),
      organizationId: new Types.ObjectId().toString(),
      occurredAt: new Date(),
      payload: {},
      status: 'pending' as const,
      attempts: 0,
      availableAt: new Date(),
    };

    await OutboxEventModel.create(base);
    await expect(OutboxEventModel.create({ ...base, aggregateId: 'other' })).rejects.toThrow();
  });
});
