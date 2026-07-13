import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentApplicationEvent } from '../events/incident.events.js';

/**
 * Commits an archive-state change and its outbox event in one transaction,
 * guarded by the expected version and the expected current archive state.
 */
export interface IncidentArchiveUnitOfWork {
  commitArchiveState(input: {
    incident: Incident;
    expectedVersion: number;
    /** What archivedAt must currently be: null when archiving, non-null when unarchiving. */
    expectArchived: boolean;
    event: IncidentApplicationEvent;
  }): Promise<Incident>;
}
