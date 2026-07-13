import { archiveIncident, unarchiveIncident } from '../../domain/incident.lifecycle.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';
import {
  createIncidentArchivedEvent,
  createIncidentUnarchivedEvent,
} from '../events/incident.events.js';
import type { IncidentArchiveUnitOfWork } from '../ports/incident-archive.unit-of-work.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import {
  assertCanArchiveIncident,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

export interface ArchiveIncidentCommand {
  incidentId: string;
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
}

interface ArchiveIncidentDependencies {
  incidentRepository: IncidentRepository;
  unitOfWork: IncidentArchiveUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

export const createArchiveIncident = (dependencies: ArchiveIncidentDependencies) =>
  async (command: ArchiveIncidentCommand) => {
    const incident = await dependencies.incidentRepository.findById(
      command.incidentId,
      command.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    assertCanArchiveIncident({ id: command.actorId, role: command.actorRole });
    const archived = archiveIncident(incident, dependencies.clock.now());
    const event = createIncidentArchivedEvent(
      {
        incidentId: archived.id,
        organizationId: archived.organizationId,
        actorId: command.actorId,
        status: archived.status,
      },
      dependencies.clock,
      dependencies.ids,
    );

    return dependencies.unitOfWork.commitArchiveState({
      incident: archived,
      expectedVersion: incident.version,
      expectArchived: false,
      event,
    });
  };

export type ArchiveIncident = ReturnType<typeof createArchiveIncident>;

export const createUnarchiveIncident = (dependencies: ArchiveIncidentDependencies) =>
  async (command: ArchiveIncidentCommand) => {
    const incident = await dependencies.incidentRepository.findById(
      command.incidentId,
      command.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    assertCanArchiveIncident({ id: command.actorId, role: command.actorRole });
    const unarchived = unarchiveIncident(incident);
    const event = createIncidentUnarchivedEvent(
      {
        incidentId: unarchived.id,
        organizationId: unarchived.organizationId,
        actorId: command.actorId,
        status: unarchived.status,
      },
      dependencies.clock,
      dependencies.ids,
    );

    return dependencies.unitOfWork.commitArchiveState({
      incident: unarchived,
      expectedVersion: incident.version,
      expectArchived: true,
      event,
    });
  };

export type UnarchiveIncident = ReturnType<typeof createUnarchiveIncident>;
