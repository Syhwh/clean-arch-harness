import { ArchivedIncidentError } from '../../domain/incident.lifecycle.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError, MentionInvalidError } from '../errors/incident.errors.js';
import { createIncidentCommentAddedEvent } from '../events/incident.events.js';
import type { IncidentCommentUnitOfWork } from '../ports/incident-comment.unit-of-work.js';
import type { MemberDirectory } from '../ports/member-directory.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import {
  assertCanComment,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface AddCommentCommand {
  incidentId: string;
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
  body: string;
  mentions: string[];
}

interface AddCommentDependencies {
  incidentRepository: IncidentRepository;
  memberDirectory: MemberDirectory;
  unitOfWork: IncidentCommentUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

export const createAddComment = (dependencies: AddCommentDependencies) =>
  async (command: AddCommentCommand) => {
    assertCanComment({ id: command.actorId, role: command.actorRole });

    const incident = await dependencies.incidentRepository.findById(
      command.incidentId,
      command.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();
    if (incident.archivedAt) throw new ArchivedIncidentError();

    const mentions = [...new Set(command.mentions)];
    if (mentions.length > 0) {
      const activeMentions = await dependencies.memberDirectory.filterActiveMembers(
        mentions,
        command.organizationId,
      );
      if (activeMentions.length !== mentions.length) throw new MentionInvalidError();
    }

    return dependencies.unitOfWork.commitComment({
      comment: {
        incidentId: incident.id,
        organizationId: incident.organizationId,
        authorId: command.actorId,
        body: command.body,
        mentions,
      },
      buildEvent: (created) =>
        createIncidentCommentAddedEvent(
          {
            incidentId: incident.id,
            organizationId: incident.organizationId,
            actorId: command.actorId,
            commentId: created.id,
            mentions,
          },
          dependencies.clock,
          dependencies.ids,
        ),
    });
  };

export type AddComment = ReturnType<typeof createAddComment>;
