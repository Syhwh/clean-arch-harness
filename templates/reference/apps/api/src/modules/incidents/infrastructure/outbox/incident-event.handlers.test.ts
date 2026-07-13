import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPersistIncidentAuditHandler,
  parseIncidentOutboxEvent,
} from './incident-event.handlers.js';
import { IncidentAuditModel } from './incident-audit.model.js';

vi.mock('./incident-audit.model.js', () => ({
  IncidentAuditModel: {
    updateOne: vi.fn(() => ({ exec: vi.fn().mockResolvedValue({}) })),
  },
}));

const occurredAt = new Date('2026-01-01T00:00:00Z');

const reportedRecord = {
  eventId: 'event-1',
  type: 'incident.reported',
  schemaVersion: 1,
  occurredAt,
  payload: {
    incidentId: 'incident-1',
    organizationId: 'organization-1',
    actorId: 'user-1',
    severity: 'critical',
    initialStatus: 'open',
  },
};

const resolvedRecord = {
  eventId: 'event-2',
  type: 'incident.resolved',
  schemaVersion: 1,
  occurredAt,
  payload: {
    incidentId: 'incident-1',
    organizationId: 'organization-1',
    actorId: 'user-2',
    previousStatus: 'mitigated',
    newStatus: 'resolved',
  },
};

describe('parseIncidentOutboxEvent', () => {
  it('parses every catalogued event type', () => {
    expect(parseIncidentOutboxEvent(reportedRecord)).toMatchObject({
      type: 'incident.reported',
      schemaVersion: 1,
      data: { initialStatus: 'open', severity: 'critical' },
    });
    expect(parseIncidentOutboxEvent(resolvedRecord)).toMatchObject({
      type: 'incident.resolved',
      data: { previousStatus: 'mitigated', newStatus: 'resolved' },
    });
  });

  it('validates statuses against the domain enum, not lifecycle literals', () => {
    expect(() =>
      parseIncidentOutboxEvent({
        ...resolvedRecord,
        payload: { ...resolvedRecord.payload, previousStatus: 'open' },
      }),
    ).not.toThrow();
  });

  it('rejects unknown event types', () => {
    expect(() => parseIncidentOutboxEvent({ ...reportedRecord, type: 'incident.exploded' }))
      .toThrow(/Unsupported incident event type/);
  });

  it('rejects unknown schema versions explicitly', () => {
    expect(() => parseIncidentOutboxEvent({ ...reportedRecord, schemaVersion: 2 }))
      .toThrow(/Unsupported schema version 2/);
    expect(() => parseIncidentOutboxEvent({ ...reportedRecord, schemaVersion: undefined }))
      .toThrow(/Unsupported schema version/);
  });

  it('rejects malformed payloads', () => {
    expect(() =>
      parseIncidentOutboxEvent({
        ...reportedRecord,
        payload: { ...reportedRecord.payload, severity: 'catastrophic' },
      }),
    ).toThrow();
    expect(() => parseIncidentOutboxEvent({ ...resolvedRecord, payload: null })).toThrow();
  });
});

describe('persist incident audit handler', () => {
  beforeEach(() => {
    vi.mocked(IncidentAuditModel.updateOne).mockClear();
  });

  it('writes event-shaped details per event type', async () => {
    const handler = createPersistIncidentAuditHandler();
    await handler(parseIncidentOutboxEvent(reportedRecord));

    expect(IncidentAuditModel.updateOne).toHaveBeenCalledWith(
      { eventId: 'event-1' },
      {
        $setOnInsert: expect.objectContaining({
          eventType: 'incident.reported',
          details: { severity: 'critical', initialStatus: 'open' },
        }),
      },
      { upsert: true },
    );
  });

  it('records both the previous and new assignee for assignment events', async () => {
    const handler = createPersistIncidentAuditHandler();
    await handler(
      parseIncidentOutboxEvent({
        eventId: 'event-9',
        type: 'incident.assigned',
        schemaVersion: 1,
        occurredAt,
        payload: {
          incidentId: 'incident-1',
          organizationId: 'organization-1',
          actorId: 'user-2',
          previousAssigneeId: 'user-old',
          assigneeId: 'user-new',
          status: 'open',
        },
      }),
    );

    expect(IncidentAuditModel.updateOne).toHaveBeenCalledWith(
      { eventId: 'event-9' },
      {
        $setOnInsert: expect.objectContaining({
          eventType: 'incident.assigned',
          details: { previousAssigneeId: 'user-old', newAssigneeId: 'user-new' },
        }),
      },
      { upsert: true },
    );
  });

  it('is idempotent: duplicate delivery issues the same eventId-keyed upsert', async () => {
    const handler = createPersistIncidentAuditHandler();
    const event = parseIncidentOutboxEvent(resolvedRecord);
    await handler(event);
    await handler(event);

    const calls = vi.mocked(IncidentAuditModel.updateOne).mock.calls;
    expect(calls).toHaveLength(2);
    for (const [filter, update, options] of calls) {
      expect(filter).toEqual({ eventId: 'event-2' });
      expect(Object.keys(update as object)).toEqual(['$setOnInsert']);
      expect(options).toEqual({ upsert: true });
    }
  });
});
