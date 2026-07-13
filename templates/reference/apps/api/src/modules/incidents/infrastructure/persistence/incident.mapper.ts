import type { Types } from 'mongoose';
import type { Incident } from '../../domain/incident.entity.js';
import type { Incident as IncidentPersistence } from './incident.model.js';

type PersistedIncident = IncidentPersistence & {
  _id: Types.ObjectId;
  __v: number;
  createdAt: Date;
  updatedAt: Date;
};

export const toDomainIncident = (incident: PersistedIncident): Incident => ({
  id: incident._id.toString(),
  version: incident.__v,
  organizationId: incident.organizationId.toString(),
  title: incident.title,
  description: incident.description,
  severity: incident.severity,
  status: incident.status,
  affectedService: incident.affectedService,
  assigneeId: incident.assigneeId?.toString() ?? null,
  createdBy: incident.createdBy.toString(),
  archivedAt: incident.archivedAt ?? null,
  createdAt: incident.createdAt,
  updatedAt: incident.updatedAt,
});
