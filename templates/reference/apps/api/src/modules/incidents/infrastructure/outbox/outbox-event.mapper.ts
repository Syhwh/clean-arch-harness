import type { IncidentApplicationEvent } from '../../application/events/incident.events.js';

/** Shape an application event into the outbox document inserted inside a unit of work. */
export const toOutboxRecord = (event: IncidentApplicationEvent) => ({
  eventId: event.eventId,
  type: event.type,
  schemaVersion: event.schemaVersion,
  aggregateType: 'incident',
  aggregateId: event.data.incidentId,
  organizationId: event.data.organizationId,
  occurredAt: event.occurredAt,
  payload: event.data,
  status: 'pending' as const,
  attempts: 0,
  availableAt: event.occurredAt,
});
