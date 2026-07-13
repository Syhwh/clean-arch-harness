import type { IncidentStatus } from '@incidentflow/contracts';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentApplicationEvent } from '../events/incident.events.js';

/**
 * Commits a lifecycle transition and its outbox event in one transaction.
 * The commit must be guarded by the expected version and the previous
 * status so a concurrent change surfaces as a conflict, never as a lost
 * update.
 */
export interface IncidentTransitionUnitOfWork {
  commitTransition(input: {
    incident: Incident;
    expectedVersion: number;
    previousStatus: IncidentStatus;
    event: IncidentApplicationEvent;
  }): Promise<Incident>;
}
