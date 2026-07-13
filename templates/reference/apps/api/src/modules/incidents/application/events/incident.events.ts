import type { IncidentSeverity, IncidentStatus, TaskStatus } from '@incidentflow/contracts';
import type { Clock, IdGenerator } from '../ports/system.js';

/**
 * Current payload schema version, persisted with every outbox event.
 * Bump when a payload shape changes; already-persisted events never mutate,
 * so the outbox parser must then handle every version it may encounter.
 */
export const INCIDENT_EVENT_SCHEMA_VERSION = 1;

interface IncidentEventEnvelope<TType extends string, TData> {
  eventId: string;
  type: TType;
  schemaVersion: typeof INCIDENT_EVENT_SCHEMA_VERSION;
  occurredAt: Date;
  data: TData;
}

export type IncidentReportedEvent = IncidentEventEnvelope<
  'incident.reported',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    severity: IncidentSeverity;
    initialStatus: IncidentStatus;
  }
>;

export type IncidentResolvedEvent = IncidentEventEnvelope<
  'incident.resolved',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    previousStatus: IncidentStatus;
    newStatus: IncidentStatus;
  }
>;

export type IncidentStatusChangedEvent = IncidentEventEnvelope<
  'incident.status-changed',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    previousStatus: IncidentStatus;
    newStatus: IncidentStatus;
  }
>;

export type IncidentArchivedEvent = IncidentEventEnvelope<
  'incident.archived',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    status: IncidentStatus;
  }
>;

export type IncidentUnarchivedEvent = IncidentEventEnvelope<
  'incident.unarchived',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    status: IncidentStatus;
  }
>;

export type IncidentAssignedEvent = IncidentEventEnvelope<
  'incident.assigned',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    previousAssigneeId: string | null;
    /** null records an unassignment. */
    assigneeId: string | null;
    status: IncidentStatus;
  }
>;

export type IncidentCommentAddedEvent = IncidentEventEnvelope<
  'incident.comment-added',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    commentId: string;
    mentions: string[];
  }
>;

export type TaskCreatedEvent = IncidentEventEnvelope<
  'task.created',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    taskId: string;
    assigneeId: string | null;
  }
>;

export type TaskStatusChangedEvent = IncidentEventEnvelope<
  'task.status-changed',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    taskId: string;
    previousStatus: TaskStatus;
    newStatus: TaskStatus;
  }
>;

export type TaskAssignedEvent = IncidentEventEnvelope<
  'task.assigned',
  {
    incidentId: string;
    organizationId: string;
    actorId: string;
    taskId: string;
    previousAssigneeId: string | null;
    assigneeId: string | null;
    status: TaskStatus;
  }
>;

export type IncidentApplicationEvent =
  | IncidentReportedEvent
  | IncidentStatusChangedEvent
  | IncidentResolvedEvent
  | IncidentAssignedEvent
  | IncidentCommentAddedEvent
  | IncidentArchivedEvent
  | IncidentUnarchivedEvent
  | TaskCreatedEvent
  | TaskStatusChangedEvent
  | TaskAssignedEvent;

const createEnvelope = <TType extends string, TData>(
  type: TType,
  data: TData,
  clock: Clock,
  ids: IdGenerator,
): IncidentEventEnvelope<TType, TData> => ({
  eventId: ids.next(),
  type,
  schemaVersion: INCIDENT_EVENT_SCHEMA_VERSION,
  occurredAt: clock.now(),
  data,
});

export const createIncidentReportedEvent = (
  input: IncidentReportedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentReportedEvent => createEnvelope('incident.reported', input, clock, ids);

export const createIncidentStatusChangedEvent = (
  input: IncidentStatusChangedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentStatusChangedEvent => createEnvelope('incident.status-changed', input, clock, ids);

export const createIncidentResolvedEvent = (
  input: IncidentResolvedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentResolvedEvent => createEnvelope('incident.resolved', input, clock, ids);

export const createIncidentAssignedEvent = (
  input: IncidentAssignedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentAssignedEvent => createEnvelope('incident.assigned', input, clock, ids);

export const createIncidentCommentAddedEvent = (
  input: IncidentCommentAddedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentCommentAddedEvent => createEnvelope('incident.comment-added', input, clock, ids);

export const createIncidentArchivedEvent = (
  input: IncidentArchivedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentArchivedEvent => createEnvelope('incident.archived', input, clock, ids);

export const createIncidentUnarchivedEvent = (
  input: IncidentUnarchivedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): IncidentUnarchivedEvent => createEnvelope('incident.unarchived', input, clock, ids);

export const createTaskCreatedEvent = (
  input: TaskCreatedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): TaskCreatedEvent => createEnvelope('task.created', input, clock, ids);

export const createTaskStatusChangedEvent = (
  input: TaskStatusChangedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): TaskStatusChangedEvent => createEnvelope('task.status-changed', input, clock, ids);

export const createTaskAssignedEvent = (
  input: TaskAssignedEvent['data'],
  clock: Clock,
  ids: IdGenerator,
): TaskAssignedEvent => createEnvelope('task.assigned', input, clock, ids);
