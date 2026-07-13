import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from 'pino';
import { IncidentOutboxProcessor } from './incident-outbox-processor.js';
import { OutboxEventModel } from './outbox-event.model.js';

interface FakeOutboxRow {
  eventId: string;
  type: string;
  schemaVersion: number;
  occurredAt: Date;
  payload: unknown;
  status: 'pending' | 'processing' | 'published' | 'dead';
  attempts: number;
  availableAt: Date;
  lockedAt: Date | null;
  lockId: string | null;
  publishedAt: Date | null;
  lastError: string | null;
}

/**
 * In-memory stand-in for OutboxEventModel that honours the exact query
 * shapes the processor issues: the claim findOneAndUpdate with its $or of
 * (pending & available) / (processing & stale lock), and the lockId-guarded
 * completion/failure updateOne.
 */
const rows: FakeOutboxRow[] = [];

interface ClaimFilter {
  $or: [
    { status: 'pending'; availableAt: { $lte: Date } },
    { status: 'processing'; lockedAt: { $lte: Date } },
  ];
}

interface UpdateDocument {
  $set?: Partial<FakeOutboxRow>;
  $unset?: Partial<Record<keyof FakeOutboxRow, unknown>>;
  $inc?: { attempts: number };
}

const applyUpdate = (row: FakeOutboxRow, update: UpdateDocument): void => {
  Object.assign(row, update.$set ?? {});
  for (const key of Object.keys(update.$unset ?? {}) as (keyof FakeOutboxRow)[]) {
    (row as Record<string, unknown>)[key] = null;
  }
  if (update.$inc) row.attempts += update.$inc.attempts;
};

vi.mock('./outbox-event.model.js', () => ({
  OutboxEventModel: {
    findOneAndUpdate: vi.fn((filter: ClaimFilter, update: UpdateDocument) => ({
      lean: () => ({
        exec: async () => {
          const [pendingBranch, staleBranch] = filter.$or;
          const candidate = rows
            .filter(
              (row) =>
                (row.status === 'pending' && row.availableAt <= pendingBranch.availableAt.$lte) ||
                (row.status === 'processing' &&
                  row.lockedAt !== null &&
                  row.lockedAt <= staleBranch.lockedAt.$lte),
            )
            .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())[0];
          if (!candidate) return null;
          applyUpdate(candidate, update);
          return { ...candidate };
        },
      }),
    })),
    updateOne: vi.fn(
      (filter: { eventId: string; status: string; lockId: string }, update: UpdateDocument) => ({
        exec: async () => {
          const row = rows.find(
            (candidate) =>
              candidate.eventId === filter.eventId &&
              candidate.status === filter.status &&
              candidate.lockId === filter.lockId,
          );
          if (row) applyUpdate(row, update);
          return { matchedCount: row ? 1 : 0 };
        },
      }),
    ),
  },
}));

const insertPending = (overrides: Partial<FakeOutboxRow> = {}): FakeOutboxRow => {
  const row: FakeOutboxRow = {
    eventId: `event-${rows.length + 1}`,
    type: 'incident.reported',
    schemaVersion: 1,
    occurredAt: new Date('2026-01-01T00:00:00Z'),
    payload: {
      incidentId: 'incident-1',
      organizationId: 'organization-1',
      actorId: 'user-1',
      severity: 'critical',
      initialStatus: 'open',
    },
    status: 'pending',
    attempts: 0,
    availableAt: new Date('2026-01-01T00:00:00Z'),
    lockedAt: null,
    lockId: null,
    publishedAt: null,
    lastError: null,
    ...overrides,
  };
  rows.push(row);
  return row;
};

const testLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as Logger;
const clockNow = new Date('2026-01-01T01:00:00Z');
const clock = { now: () => clockNow };

const createProcessor = (handler: () => Promise<void>, maxAttempts = 5) =>
  new IncidentOutboxProcessor([handler], clock, testLogger, {
    pollIntervalMs: 1_000,
    batchSize: 10,
    lockTimeoutMs: 30_000,
    maxAttempts,
  });

beforeEach(() => {
  rows.length = 0;
  vi.mocked(OutboxEventModel.findOneAndUpdate).mockClear();
  vi.mocked(OutboxEventModel.updateOne).mockClear();
  vi.mocked(testLogger.warn).mockClear();
  vi.mocked(testLogger.error).mockClear();
});

describe('incident outbox processor', () => {
  it('claims a pending event, delivers it, and marks it published', async () => {
    const row = insertPending();
    const handler = vi.fn().mockResolvedValue(undefined);

    await createProcessor(handler).runOnce();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: row.eventId, type: 'incident.reported' }),
    );
    expect(row).toMatchObject({ status: 'published', publishedAt: clockNow, lockId: null });
  });

  it('requeues a failed delivery with backoff and records the error', async () => {
    const row = insertPending();
    const handler = vi.fn().mockRejectedValue(new Error('audit store unavailable'));

    await createProcessor(handler).runOnce();

    expect(row.status).toBe('pending');
    expect(row.attempts).toBe(1);
    expect(row.lastError).toBe('audit store unavailable');
    expect(row.availableAt.getTime()).toBe(clockNow.getTime() + 1_000);
    expect(testLogger.warn).toHaveBeenCalled();
  });

  it('dead-letters an event once attempts are exhausted', async () => {
    const row = insertPending({ attempts: 4 });
    const handler = vi.fn().mockRejectedValue(new Error('still failing'));

    await createProcessor(handler, 5).runOnce();

    expect(row.status).toBe('dead');
    expect(row.attempts).toBe(5);
    expect(testLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ dead: true }),
      'Incident event moved to dead-letter state',
    );
  });

  it('reclaims a processing event whose lock went stale', async () => {
    const row = insertPending({
      status: 'processing',
      lockedAt: new Date(clockNow.getTime() - 60_000),
      lockId: 'crashed-worker',
      attempts: 1,
    });
    const handler = vi.fn().mockResolvedValue(undefined);

    await createProcessor(handler).runOnce();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(row.status).toBe('published');
  });

  it('does not touch a fresh lock held by another worker', async () => {
    insertPending({
      status: 'processing',
      lockedAt: new Date(clockNow.getTime() - 1_000),
      lockId: 'other-worker',
      attempts: 1,
    });
    const handler = vi.fn();

    await createProcessor(handler).runOnce();

    expect(handler).not.toHaveBeenCalled();
    expect(rows[0]?.status).toBe('processing');
    expect(rows[0]?.lockId).toBe('other-worker');
  });

  it('cannot complete an event after losing its lock to another worker', async () => {
    const row = insertPending();
    const handler = vi.fn().mockImplementation(async () => {
      row.lockId = 'thief';
    });

    await createProcessor(handler).runOnce();

    expect(row.status).toBe('processing');
    expect(row.lockId).toBe('thief');
    expect(row.publishedAt).toBeNull();
  });

  it('poisons unparseable events through the same retry path', async () => {
    const row = insertPending({ schemaVersion: 99 });
    const handler = vi.fn();

    await createProcessor(handler).runOnce();

    expect(handler).not.toHaveBeenCalled();
    expect(row.status).toBe('pending');
    expect(row.lastError).toMatch(/Unsupported schema version/);
  });
});
