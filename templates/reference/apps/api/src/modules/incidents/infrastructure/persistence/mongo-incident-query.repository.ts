import { Types } from 'mongoose';
import type {
  IncidentListPage,
  IncidentQueryRepository,
  ListIncidentsCriteria,
} from '../../application/queries/incident-query.repository.js';
import { toDomainIncident } from './incident.mapper.js';
import { IncidentModel } from './incident.model.js';

export class MongoIncidentQueryRepository implements IncidentQueryRepository {
  async list(criteria: ListIncidentsCriteria): Promise<IncidentListPage> {
    const filter: Record<string, unknown> = {
      organizationId: new Types.ObjectId(criteria.organizationId),
      archivedAt: null,
    };
    if (criteria.status) filter.status = criteria.status;
    if (criteria.severity) filter.severity = criteria.severity;
    if (criteria.assigneeId !== undefined) {
      filter.assigneeId = criteria.assigneeId ? new Types.ObjectId(criteria.assigneeId) : null;
    }

    const sortField = criteria.sort === 'newest_created' ? 'createdAt' : 'updatedAt';
    const sort: Record<string, 1 | -1> = { [sortField]: -1, _id: -1 };

    // Seek beats skip on deep pages: continue strictly after the cursor's
    // (sortValue, _id) pair under the same descending order.
    const seekFilter = criteria.cursor
      ? {
          $or: [
            { [sortField]: { $lt: new Date(criteria.cursor.sortValue) } },
            {
              [sortField]: new Date(criteria.cursor.sortValue),
              _id: { $lt: new Types.ObjectId(criteria.cursor.id) },
            },
          ],
        }
      : null;

    const findFilter = seekFilter ? { $and: [filter, seekFilter] } : filter;
    const skip = criteria.cursor ? 0 : (criteria.page - 1) * criteria.pageSize;

    const [documents, totalItems] = await Promise.all([
      IncidentModel.find(findFilter).sort(sort).skip(skip).limit(criteria.pageSize).exec(),
      IncidentModel.countDocuments(filter).exec(),
    ]);

    const incidents = documents.map((document) => toDomainIncident(document));
    const lastIncident = incidents.length === criteria.pageSize ? incidents.at(-1) : undefined;

    return {
      items: incidents.map((incident) => ({
        id: incident.id,
        title: incident.title,
        description: incident.description,
        severity: incident.severity,
        status: incident.status,
        affectedService: incident.affectedService,
        assigneeId: incident.assigneeId,
        createdAt: incident.createdAt,
        updatedAt: incident.updatedAt,
      })),
      totalItems,
      nextCursor: lastIncident
        ? {
            sortValue: (criteria.sort === 'newest_created'
              ? lastIncident.createdAt
              : lastIncident.updatedAt
            ).toISOString(),
            id: lastIncident.id,
          }
        : null,
    };
  }
}
