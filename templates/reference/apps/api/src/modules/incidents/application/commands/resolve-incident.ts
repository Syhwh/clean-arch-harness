import { transitionIncident } from '../../domain/incident.lifecycle.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';
import { createIncidentResolvedEvent } from '../events/incident.events.js';
import type { IncidentTransitionUnitOfWork } from '../ports/incident-transition.unit-of-work.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import {
  assertCanResolveIncident,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface ResolveIncidentCommand {
  incidentId: string;
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
}

interface ResolveIncidentDependencies {
  incidentRepository: IncidentRepository;
  unitOfWork: IncidentTransitionUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

export const createResolveIncident = (dependencies: ResolveIncidentDependencies) =>
  async (command: ResolveIncidentCommand) => {
    const incident = await dependencies.incidentRepository.findById(
      command.incidentId,
      command.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    assertCanResolveIncident(
      { id: command.actorId, role: command.actorRole },
      incident,
    );
    const resolvedIncident = transitionIncident(incident, 'resolved');
    const event = createIncidentResolvedEvent(
      {
        incidentId: resolvedIncident.id,
        organizationId: resolvedIncident.organizationId,
        actorId: command.actorId,
        previousStatus: incident.status,
        newStatus: resolvedIncident.status,
      },
      dependencies.clock,
      dependencies.ids,
    );

    return dependencies.unitOfWork.commitTransition({
      incident: resolvedIncident,
      expectedVersion: incident.version,
      previousStatus: incident.status,
      event,
    });
  };

export type ResolveIncident = ReturnType<typeof createResolveIncident>;
