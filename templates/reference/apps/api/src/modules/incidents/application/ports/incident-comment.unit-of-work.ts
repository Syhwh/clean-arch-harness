import type { IncidentCommentAddedEvent } from '../events/incident.events.js';
import type { IncidentComment } from './incident-comment.repository.js';

/**
 * Persists the comment and its `incident.comment-added` outbox event in one
 * transaction. The comment id is assigned mid-transaction, so the
 * application supplies `buildEvent` — same shape as the report unit of work.
 */
export interface IncidentCommentUnitOfWork {
  commitComment(input: {
    comment: {
      incidentId: string;
      organizationId: string;
      authorId: string;
      body: string;
      mentions: string[];
    };
    buildEvent: (created: IncidentComment) => IncidentCommentAddedEvent;
  }): Promise<IncidentComment>;
}
