import { Types } from 'mongoose';
import type {
  IncidentAuditEntry,
  IncidentAuditQueryRepository,
} from '../../application/queries/incident-audit.repository.js';
import { IncidentAuditModel } from './incident-audit.model.js';

export class MongoIncidentAuditQueryRepository implements IncidentAuditQueryRepository {
  async listForIncident(
    organizationId: string,
    incidentId: string,
  ): Promise<IncidentAuditEntry[]> {
    const documents = await IncidentAuditModel.find({
      organizationId: new Types.ObjectId(organizationId),
      incidentId: new Types.ObjectId(incidentId),
    })
      .sort({ occurredAt: 1, _id: 1 })
      .lean()
      .exec();

    return documents.map((document) => ({
      id: document._id.toString(),
      eventId: document.eventId,
      eventType: document.eventType,
      actorId: document.actorId.toString(),
      details: (document.details ?? {}) as Record<string, unknown>,
      occurredAt: document.occurredAt,
    }));
  }
}
