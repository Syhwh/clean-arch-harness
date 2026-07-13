import { isValidObjectId } from 'mongoose';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import { toDomainIncident } from './incident.mapper.js';
import { IncidentModel } from './incident.model.js';

export class MongoIncidentRepository implements IncidentRepository {
  async findById(incidentId: string, organizationId: string) {
    if (!isValidObjectId(incidentId) || !isValidObjectId(organizationId)) return null;

    const incident = await IncidentModel.findOne({
      _id: incidentId,
      organizationId,
    }).exec();

    return incident ? toDomainIncident(incident) : null;
  }
}
