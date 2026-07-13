import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';
import type {
  IncidentComment,
  IncidentCommentRepository,
} from '../ports/incident-comment.repository.js';

export interface ListCommentsQuery {
  incidentId: string;
  organizationId: string;
}

interface ListCommentsDependencies {
  incidentRepository: IncidentRepository;
  comments: IncidentCommentRepository;
}

export const createListComments =
  (dependencies: ListCommentsDependencies) =>
  async (query: ListCommentsQuery): Promise<IncidentComment[]> => {
    // Existence first: a cross-tenant probe sees 404, never an empty thread.
    const incident = await dependencies.incidentRepository.findById(
      query.incidentId,
      query.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    return dependencies.comments.listForIncident(query.organizationId, query.incidentId);
  };

export type ListComments = ReturnType<typeof createListComments>;
