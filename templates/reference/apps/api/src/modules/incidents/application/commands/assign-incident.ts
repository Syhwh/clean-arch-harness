import { assignIncident } from '../../domain/incident.lifecycle.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import {
  AssigneeNotEligibleError,
  IncidentNotFoundError,
} from '../errors/incident.errors.js';
import { createIncidentAssignedEvent } from '../events/incident.events.js';
import type { IncidentAssignmentUnitOfWork } from '../ports/incident-assignment.unit-of-work.js';
import type { MemberDirectory } from '../ports/member-directory.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import {
  assertCanAssignIncident,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface AssignIncidentCommand {
  incidentId: string;
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
  /** null clears the assignment. */
  assigneeId: string | null;
}

interface AssignIncidentDependencies {
  incidentRepository: IncidentRepository;
  memberDirectory: MemberDirectory;
  unitOfWork: IncidentAssignmentUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

export const createAssignIncident = (dependencies: AssignIncidentDependencies) =>
  async (command: AssignIncidentCommand) => {
    assertCanAssignIncident({ id: command.actorId, role: command.actorRole });

    const incident = await dependencies.incidentRepository.findById(
      command.incidentId,
      command.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    if (
      command.assigneeId !== null &&
      !(await dependencies.memberDirectory.isActiveMember(
        command.assigneeId,
        command.organizationId,
      ))
    ) {
      throw new AssigneeNotEligibleError();
    }

    const assignedIncident = assignIncident(incident, command.assigneeId);
    const event = createIncidentAssignedEvent(
      {
        incidentId: assignedIncident.id,
        organizationId: assignedIncident.organizationId,
        actorId: command.actorId,
        previousAssigneeId: incident.assigneeId,
        assigneeId: assignedIncident.assigneeId,
        status: assignedIncident.status,
      },
      dependencies.clock,
      dependencies.ids,
    );

    return dependencies.unitOfWork.commitAssignment({
      incident: assignedIncident,
      expectedVersion: incident.version,
      event,
    });
  };

export type AssignIncident = ReturnType<typeof createAssignIncident>;
