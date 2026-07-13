import type { RequestHandler } from 'express';
import { collectDefaultMetrics, Counter, Gauge, Registry } from 'prom-client';

export const metricsRegistry = new Registry();
collectDefaultMetrics({ register: metricsRegistry });

export const outboxEventsPublishedTotal = new Counter({
  name: 'outbox_events_published_total',
  help: 'Outbox events delivered to every handler.',
  labelNames: ['type'] as const,
  registers: [metricsRegistry],
});

export const outboxEventsRetriedTotal = new Counter({
  name: 'outbox_events_retried_total',
  help: 'Outbox deliveries that failed and were requeued.',
  labelNames: ['type'] as const,
  registers: [metricsRegistry],
});

export const outboxEventsDeadTotal = new Counter({
  name: 'outbox_events_dead_total',
  help: 'Outbox events moved to the dead-letter state. Alert on any increase.',
  labelNames: ['type'] as const,
  registers: [metricsRegistry],
});

export interface OutboxQueueDepthSample {
  pending: number;
  processing: number;
  dead: number;
  oldestPendingAgeSeconds: number;
}

let queueDepthProvider: (() => Promise<OutboxQueueDepthSample>) | null = null;

/** The incidents module wires this at composition time; scrapes read live depth. */
export const setOutboxQueueDepthProvider = (
  provider: () => Promise<OutboxQueueDepthSample>,
): void => {
  queueDepthProvider = provider;
};

const outboxLagGauge = new Gauge({
  name: 'outbox_oldest_pending_age_seconds',
  help: 'Age of the oldest deliverable pending event (event lag).',
  registers: [metricsRegistry],
});

new Gauge({
  name: 'outbox_events',
  help: 'Outbox queue depth by state.',
  labelNames: ['state'] as const,
  registers: [metricsRegistry],
  async collect() {
    if (!queueDepthProvider) return;
    const depth = await queueDepthProvider();
    this.set({ state: 'pending' }, depth.pending);
    this.set({ state: 'processing' }, depth.processing);
    this.set({ state: 'dead' }, depth.dead);
    outboxLagGauge.set(depth.oldestPendingAgeSeconds);
  },
});

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'HTTP requests by method and status code.',
  labelNames: ['method', 'status'] as const,
  registers: [metricsRegistry],
});

/** Counts every finished response; latency lives in the request log. */
export const countHttpRequests: RequestHandler = (request, response, next) => {
  response.on('finish', () => {
    httpRequestsTotal.inc({ method: request.method, status: String(response.statusCode) });
  });
  next();
};

import { asyncHandler } from '../http/async-handler.js';
import { AppError } from '../errors/app-error.js';

/**
 * Serves Prometheus metrics. Collection can hit MongoDB (queue-depth gauge),
 * so it runs through asyncHandler — a collection failure becomes a 500 the
 * scraper sees, not a hung request or unhandled rejection. When
 * `expectedToken` is set, the endpoint requires a matching bearer token so
 * it can be exposed without relying solely on network placement.
 */
export const createMetricsHandler = (expectedToken?: string): RequestHandler =>
  asyncHandler(async (request, response) => {
    if (expectedToken) {
      const provided = request.header('authorization')?.replace(/^Bearer\s+/i, '');
      if (provided !== expectedToken) {
        throw new AppError(401, 'METRICS_UNAUTHORIZED', 'A valid metrics token is required.');
      }
    }

    response.setHeader('Content-Type', metricsRegistry.contentType);
    response.end(await metricsRegistry.metrics());
  });
