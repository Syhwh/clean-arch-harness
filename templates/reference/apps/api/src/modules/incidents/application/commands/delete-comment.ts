import { CommentNotFoundError } from '../errors/incident.errors.js';
import type { IncidentCommentRepository } from '../ports/incident-comment.repository.js';
import type { Clock } from '../ports/system.js';
import {
  assertCanDeleteComment,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface DeleteCommentCommand {
  commentId: string;
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
}

interface DeleteCommentDependencies {
  comments: IncidentCommentRepository;
  clock: Clock;
}

export const createDeleteComment = (dependencies: DeleteCommentDependencies) =>
  async (command: DeleteCommentCommand) => {
    const comment = await dependencies.comments.findById(
      command.commentId,
      command.organizationId,
    );
    if (!comment || comment.deletedAt) throw new CommentNotFoundError();

    assertCanDeleteComment({ id: command.actorId, role: command.actorRole }, comment.authorId);

    const tombstoned = await dependencies.comments.tombstone(
      command.commentId,
      command.organizationId,
      command.actorId,
      dependencies.clock.now(),
    );
    if (!tombstoned) throw new CommentNotFoundError();
  };

export type DeleteComment = ReturnType<typeof createDeleteComment>;
