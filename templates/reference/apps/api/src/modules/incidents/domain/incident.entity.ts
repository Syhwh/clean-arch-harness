import type { IncidentSeverity, IncidentStatus } from '@incidentflow/contracts';

export interface Incident {
  id: string;
  version: number;
  organizationId: string;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  affectedService: string;
  assigneeId: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
}

export type CreateIncidentInput = Omit<
  Incident,
  'id' | 'version' | 'status' | 'createdAt' | 'updatedAt' | 'archivedAt'
>;
