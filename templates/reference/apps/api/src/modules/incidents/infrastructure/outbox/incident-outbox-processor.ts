import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { Clock } from '../../application/ports/system.js';
import {
  parseIncidentOutboxEvent,
  type DurableIncidentEventHandler,
} from './incident-event.handlers.js';
import { OutboxEventModel } from './outbox-event.model.js';

export interface IncidentOutboxProcessorOptions {
  pollIntervalMs: number;
  batchSize: number;
  lockTimeoutMs: number;
  maxAttempts: number;
  /** Observability taps; the processor works identically without them. */
  hooks?: {
    onPublished?(eventType: string): void;
    onRetry?(eventType: string): void;
    onDeadLetter?(eventType: string): void;
  };
}

export class IncidentOutboxProcessor {
  #timer?: NodeJS.Timeout;
  #running?: Promise<void>;

  public constructor(
    private readonly handlers: readonly DurableIncidentEventHandler[],
    private readonly clock: Clock,
    private readonly logger: Logger,
    private readonly options: IncidentOutboxProcessorOptions,
  ) {}

  start(): void {
    if (this.#timer) return;
    this.#timer = setInterval(() => this.#scheduleRun(), this.options.pollIntervalMs);
    this.#timer.unref();
    this.#scheduleRun();
  }

  async stop(): Promise<void> {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    await this.#running;
  }

  async runOnce(): Promise<void> {
    for (let processed = 0; processed < this.options.batchSize; processed += 1) {
      const lockId = randomUUID();
      const now = this.clock.now();
      const staleBefore = new Date(now.getTime() - this.options.lockTimeoutMs);
      const record = await OutboxEventModel.findOneAndUpdate(
        {
          $or: [
            { status: 'pending', availableAt: { $lte: now } },
            { status: 'processing', lockedAt: { $lte: staleBefore } },
          ],
        },
        {
          $set: { status: 'processing', lockedAt: now, lockId },
          $inc: { attempts: 1 },
        },
        { new: true, sort: { occurredAt: 1, _id: 1 } },
      ).lean().exec();

      if (!record) return;

      try {
        const event = parseIncidentOutboxEvent(record);
        for (const handler of this.handlers) await handler(event);

        await OutboxEventModel.updateOne(
          { eventId: record.eventId, status: 'processing', lockId },
          {
            $set: { status: 'published', publishedAt: this.clock.now() },
            $unset: { lockedAt: 1, lockId: 1, lastError: 1 },
          },
        ).exec();
        this.options.hooks?.onPublished?.(record.type);
      } catch (error) {
        const attempts = record.attempts;
        const dead = attempts >= this.options.maxAttempts;
        const retryDelayMs = Math.min(60_000, 1_000 * 2 ** Math.max(0, attempts - 1));
        await OutboxEventModel.updateOne(
          { eventId: record.eventId, status: 'processing', lockId },
          {
            $set: {
              status: dead ? 'dead' : 'pending',
              availableAt: new Date(this.clock.now().getTime() + retryDelayMs),
              lastError: error instanceof Error ? error.message : 'Unknown event handler failure',
            },
            $unset: { lockedAt: 1, lockId: 1 },
          },
        ).exec();

        if (dead) this.options.hooks?.onDeadLetter?.(record.type);
        else this.options.hooks?.onRetry?.(record.type);

        this.logger[dead ? 'error' : 'warn'](
          { err: error, eventId: record.eventId, attempts, dead },
          dead ? 'Incident event moved to dead-letter state' : 'Incident event delivery failed',
        );
      }
    }
  }

  #scheduleRun(): void {
    if (this.#running) return;
    this.#running = this.runOnce()
      .catch((error: unknown) => {
        this.logger.error({ err: error }, 'Incident outbox polling failed');
      })
      .finally(() => {
        this.#running = undefined;
      });
  }
}
