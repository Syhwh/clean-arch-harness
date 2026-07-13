import type { IncidentStatus } from '@incidentflow/contracts';
import { transitionIncident } from '../../domain/incident.lifecycle.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import {
  IncidentNotFoundError,
  IncidentStatusChangeNotSupportedError,
} from '../errors/incident.errors.js';
import { createIncidentStatusChangedEvent } from '../events/incident.events.js';
import type { IncidentTransitionUnitOfWork } from '../ports/incident-transition.unit-of-work.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import {
  assertCanChangeIncidentStatus,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface ChangeIncidentStatusCommand {
  incidentId: string;
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
  targetStatus: IncidentStatus;
}

interface ChangeIncidentStatusDependencies {
  incidentRepository: IncidentRepository;
  unitOfWork: IncidentTransitionUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

/**
 * Generic lifecycle transition command. Which transitions are legal is the
 * domain FSM's decision; this command only refuses `resolved`, which has its
 * own richer command (and event) so resolution stays a first-class act.
 */
export const createChangeIncidentStatus = (dependencies: ChangeIncidentStatusDependencies) =>
  async (command: ChangeIncidentStatusCommand) => {
    if (command.targetStatus === 'resolved') {
      throw new IncidentStatusChangeNotSupportedError();
    }

    const incident = await dependencies.incidentRepository.findById(
      command.incidentId,
      command.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    assertCanChangeIncidentStatus(
      { id: command.actorId, role: command.actorRole },
      incident,
    );
    const changedIncident = transitionIncident(incident, command.targetStatus);
    const event = createIncidentStatusChangedEvent(
      {
        incidentId: changedIncident.id,
        organizationId: changedIncident.organizationId,
        actorId: command.actorId,
        previousStatus: incident.status,
        newStatus: changedIncident.status,
      },
      dependencies.clock,
      dependencies.ids,
    );

    return dependencies.unitOfWork.commitTransition({
      incident: changedIncident,
      expectedVersion: incident.version,
      previousStatus: incident.status,
      event,
    });
  };

export type ChangeIncidentStatus = ReturnType<typeof createChangeIncidentStatus>;
