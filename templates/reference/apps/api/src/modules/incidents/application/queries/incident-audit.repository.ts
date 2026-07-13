export interface IncidentAuditEntry {
  id: string;
  eventId: string;
  eventType: string;
  actorId: string;
  /** Event-shaped facts; contents depend on eventType. */
  details: Record<string, unknown>;
  occurredAt: Date;
}

/** Read-only port over the audit trail the outbox handlers persist. */
export interface IncidentAuditQueryRepository {
  listForIncident(organizationId: string, incidentId: string): Promise<IncidentAuditEntry[]>;
}
