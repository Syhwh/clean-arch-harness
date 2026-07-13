import type { CreateIncidentInput, Incident } from '../../domain/incident.entity.js';
import type { IncidentReportedEvent } from '../events/incident.events.js';

/**
 * Persists a new incident and its `incident.reported` outbox event in one
 * transaction. The incident id is assigned by the store mid-transaction, so
 * the application layer supplies `buildEvent` and infrastructure invokes it
 * once the created incident exists — event content stays an application
 * concern, atomicity stays an infrastructure concern.
 */
export interface IncidentReportUnitOfWork {
  commitReport(input: {
    incident: CreateIncidentInput;
    buildEvent: (created: Incident) => IncidentReportedEvent;
  }): Promise<Incident>;
}
