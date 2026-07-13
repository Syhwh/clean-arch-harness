import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';

export interface GetIncidentQuery {
  incidentId: string;
  organizationId: string;
}

export const createGetIncident =
  (incidentRepository: IncidentRepository) =>
  async (query: GetIncidentQuery): Promise<Incident> => {
    const incident = await incidentRepository.findById(query.incidentId, query.organizationId);
    if (!incident) throw new IncidentNotFoundError();
    return incident;
  };

export type GetIncident = ReturnType<typeof createGetIncident>;
