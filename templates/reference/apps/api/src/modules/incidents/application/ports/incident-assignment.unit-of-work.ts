import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentAssignedEvent } from '../events/incident.events.js';

/**
 * Commits an assignment change and its outbox event in one transaction,
 * guarded by the expected version and the not-archived invariant.
 */
export interface IncidentAssignmentUnitOfWork {
  commitAssignment(input: {
    incident: Incident;
    expectedVersion: number;
    event: IncidentAssignedEvent;
  }): Promise<Incident>;
}
