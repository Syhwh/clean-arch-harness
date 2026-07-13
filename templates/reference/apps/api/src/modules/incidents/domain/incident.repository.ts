import type { Incident } from './incident.entity.js';

/** Persistence required by command use cases that load and change domain entities. */
export interface IncidentRepository {
  findById(incidentId: string, organizationId: string): Promise<Incident | null>;
}
