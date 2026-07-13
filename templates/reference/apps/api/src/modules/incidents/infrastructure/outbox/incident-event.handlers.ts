import { z } from 'zod';
import type { Logger } from 'pino';
import { incidentSeverities, incidentStatuses, taskStatuses } from '@incidentflow/contracts';
import {
  INCIDENT_EVENT_SCHEMA_VERSION,
  type IncidentApplicationEvent,
} from '../../application/events/incident.events.js';
import { IncidentAuditModel } from './incident-audit.model.js';

const actorFields = {
  incidentId: z.string(),
  organizationId: z.string(),
  actorId: z.string(),
};

/**
 * One schema per event type, discriminated by the outbox record's `type`.
 * Statuses validate against the domain enum, not literals — which transitions
 * are legal is the lifecycle's job; the parser only guards the payload shape.
 */
const eventPayloadSchemas = {
  'incident.reported': z.object({
    ...actorFields,
    severity: z.enum(incidentSeverities),
    initialStatus: z.enum(incidentStatuses),
  }),
  'incident.status-changed': z.object({
    ...actorFields,
    previousStatus: z.enum(incidentStatuses),
    newStatus: z.enum(incidentStatuses),
  }),
  'incident.resolved': z.object({
    ...actorFields,
    previousStatus: z.enum(incidentStatuses),
    newStatus: z.enum(incidentStatuses),
  }),
  'incident.assigned': z.object({
    ...actorFields,
    previousAssigneeId: z.string().nullable(),
    assigneeId: z.string().nullable(),
    status: z.enum(incidentStatuses),
  }),
  'incident.comment-added': z.object({
    ...actorFields,
    commentId: z.string(),
    mentions: z.array(z.string()),
  }),
  'incident.archived': z.object({
    ...actorFields,
    status: z.enum(incidentStatuses),
  }),
  'incident.unarchived': z.object({
    ...actorFields,
    status: z.enum(incidentStatuses),
  }),
  'task.created': z.object({
    ...actorFields,
    taskId: z.string(),
    assigneeId: z.string().nullable(),
  }),
  'task.status-changed': z.object({
    ...actorFields,
    taskId: z.string(),
    previousStatus: z.enum(taskStatuses),
    newStatus: z.enum(taskStatuses),
  }),
  'task.assigned': z.object({
    ...actorFields,
    taskId: z.string(),
    previousAssigneeId: z.string().nullable(),
    assigneeId: z.string().nullable(),
    status: z.enum(taskStatuses),
  }),
} satisfies Record<IncidentApplicationEvent['type'], z.ZodType>;

const isKnownEventType = (type: string): type is IncidentApplicationEvent['type'] =>
  type in eventPayloadSchemas;

export const parseIncidentOutboxEvent = (record: {
  eventId: string;
  type: string;
  schemaVersion?: number | null;
  occurredAt: Date;
  payload: unknown;
}): IncidentApplicationEvent => {
  if (!isKnownEventType(record.type)) {
    throw new Error(`Unsupported incident event type: ${record.type}`);
  }

  if (record.schemaVersion !== INCIDENT_EVENT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported schema version ${String(record.schemaVersion)} for event type ${record.type}.`,
    );
  }

  return {
    eventId: record.eventId,
    type: record.type,
    schemaVersion: INCIDENT_EVENT_SCHEMA_VERSION,
    occurredAt: record.occurredAt,
    data: eventPayloadSchemas[record.type].parse(record.payload),
  } as IncidentApplicationEvent;
};

/**
 * Contract for every durable incident event handler:
 *
 * - Delivery is **at-least-once**: the same event may arrive again after a
 *   crash or timeout, so every handler MUST be idempotent.
 * - Handlers run sequentially per event; when handler N fails, handlers
 *   1..N-1 re-run in full on the retry.
 * - Retries with backoff mean there is **no per-aggregate ordering
 *   guarantee** — a consumer must never assume it sees events in order.
 */
export type DurableIncidentEventHandler = (event: IncidentApplicationEvent) => Promise<void>;

/**
 * Event-shaped audit payload: each event type records exactly the facts it
 * carries, instead of forcing everything into a status transition. `null`
 * means "not an audited event" (comments live in the discussion thread).
 */
const toAuditDetails = (event: IncidentApplicationEvent): Record<string, unknown> | null => {
  switch (event.type) {
    case 'incident.comment-added':
      return null;
    case 'incident.reported':
      return { severity: event.data.severity, initialStatus: event.data.initialStatus };
    case 'incident.status-changed':
    case 'incident.resolved':
      return { previousStatus: event.data.previousStatus, newStatus: event.data.newStatus };
    case 'incident.assigned':
      return {
        previousAssigneeId: event.data.previousAssigneeId,
        newAssigneeId: event.data.assigneeId,
      };
    case 'incident.archived':
    case 'incident.unarchived':
      return { status: event.data.status };
    case 'task.created':
      return { taskId: event.data.taskId, assigneeId: event.data.assigneeId };
    case 'task.status-changed':
      return {
        taskId: event.data.taskId,
        previousStatus: event.data.previousStatus,
        newStatus: event.data.newStatus,
      };
    case 'task.assigned':
      return {
        taskId: event.data.taskId,
        previousAssigneeId: event.data.previousAssigneeId,
        newAssigneeId: event.data.assigneeId,
      };
  }
};

export const createPersistIncidentAuditHandler = (): DurableIncidentEventHandler =>
  async (event) => {
    const details = toAuditDetails(event);
    if (!details) return;

    await IncidentAuditModel.updateOne(
      { eventId: event.eventId },
      {
        $setOnInsert: {
          eventId: event.eventId,
          eventType: event.type,
          incidentId: event.data.incidentId,
          organizationId: event.data.organizationId,
          actorId: event.data.actorId,
          details,
          occurredAt: event.occurredAt,
        },
      },
      { upsert: true },
    ).exec();
  };

export const createLogIncidentEventHandler = (logger: Logger): DurableIncidentEventHandler =>
  async (event) => {
    logger.info(
      {
        event: event.type,
        eventId: event.eventId,
        occurredAt: event.occurredAt,
        ...event.data,
      },
      'Incident application event delivered',
    );
  };
