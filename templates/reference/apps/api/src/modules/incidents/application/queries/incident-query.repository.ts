import type { IncidentSeverity, IncidentStatus } from '@incidentflow/contracts';
import type { IncidentCursor } from './incident-cursor.js';

export type IncidentListSort = 'recently_updated' | 'newest_created';

export interface ListIncidentsCriteria {
  organizationId: string;
  page: number;
  pageSize: number;
  status?: IncidentStatus;
  severity?: IncidentSeverity;
  /** `null` means unassigned; `undefined` means do not filter by assignee. */
  assigneeId?: string | null;
  sort: IncidentListSort;
  /** Seek position; when present the page number is ignored (no skip). */
  cursor?: IncidentCursor;
}

export interface IncidentListItem {
  id: string;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  affectedService: string;
  assigneeId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IncidentListPage {
  items: IncidentListItem[];
  totalItems: number;
  /** Seek position of the last returned item; null when the page is the end. */
  nextCursor: IncidentCursor | null;
}

/** Read-only port tailored to incident list screens, not domain entity persistence. */
export interface IncidentQueryRepository {
  list(criteria: ListIncidentsCriteria): Promise<IncidentListPage>;
}
