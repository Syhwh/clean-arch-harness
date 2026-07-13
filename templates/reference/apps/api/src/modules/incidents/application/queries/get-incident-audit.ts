import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';
import type {
  IncidentAuditEntry,
  IncidentAuditQueryRepository,
} from './incident-audit.repository.js';

export interface GetIncidentAuditQuery {
  incidentId: string;
  organizationId: string;
}

interface GetIncidentAuditDependencies {
  incidentRepository: IncidentRepository;
  auditQueries: IncidentAuditQueryRepository;
}

export const createGetIncidentAudit =
  (dependencies: GetIncidentAuditDependencies) =>
  async (query: GetIncidentAuditQuery): Promise<IncidentAuditEntry[]> => {
    // Org-scoped existence check first: a cross-tenant probe sees 404,
    // never an empty timeline that confirms the incident exists.
    const incident = await dependencies.incidentRepository.findById(
      query.incidentId,
      query.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    return dependencies.auditQueries.listForIncident(query.organizationId, query.incidentId);
  };

export type GetIncidentAudit = ReturnType<typeof createGetIncidentAudit>;
