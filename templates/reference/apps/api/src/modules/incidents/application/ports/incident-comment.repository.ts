export interface IncidentComment {
  id: string;
  incidentId: string;
  organizationId: string;
  authorId: string;
  body: string;
  mentions: string[];
  deletedAt: Date | null;
  createdAt: Date;
}

export interface IncidentCommentRepository {
  listForIncident(organizationId: string, incidentId: string): Promise<IncidentComment[]>;
  findById(commentId: string, organizationId: string): Promise<IncidentComment | null>;
  /** Guarded on not-yet-deleted: a raced double delete loses. */
  tombstone(
    commentId: string,
    organizationId: string,
    deletedBy: string,
    deletedAt: Date,
  ): Promise<boolean>;
}
