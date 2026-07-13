import type { Incident } from '../../domain/incident.entity.js';
import { IncidentActionForbiddenError } from '../errors/incident.errors.js';

export type IncidentActorRole =
  | 'organization_admin'
  | 'incident_manager'
  | 'responder'
  | 'viewer';

export interface IncidentActor {
  id: string;
  role: IncidentActorRole;
}

/** Admins and incident managers act on any incident; responders only on their own. */
const canManageIncident = (actor: IncidentActor, incident: Incident): boolean =>
  actor.role === 'organization_admin' ||
  actor.role === 'incident_manager' ||
  (actor.role === 'responder' && incident.assigneeId === actor.id);

export const assertCanResolveIncident = (actor: IncidentActor, incident: Incident): void => {
  if (!canManageIncident(actor, incident)) throw new IncidentActionForbiddenError();
};

export const assertCanChangeIncidentStatus = (actor: IncidentActor, incident: Incident): void => {
  if (!canManageIncident(actor, incident)) throw new IncidentActionForbiddenError();
};

/** Everyone but read-only viewers may report incidents. */
export const assertCanReportIncident = (actor: IncidentActor): void => {
  if (actor.role === 'viewer') throw new IncidentActionForbiddenError();
};

/** Discussion is part of the response: viewers stay read-only. */
export const assertCanComment = (actor: IncidentActor): void => {
  if (actor.role === 'viewer') throw new IncidentActionForbiddenError();
};

/** Authors may delete their own comments; admins may delete any. */
export const assertCanDeleteComment = (actor: IncidentActor, authorId: string): void => {
  if (actor.id !== authorId && actor.role !== 'organization_admin') {
    throw new IncidentActionForbiddenError();
  }
};

/** Any non-viewer can add tasks; working a task needs ownership or coordination rights. */
export const assertCanCreateTask = (actor: IncidentActor): void => {
  if (actor.role === 'viewer') throw new IncidentActionForbiddenError();
};

export const assertCanWorkTask = (actor: IncidentActor, taskAssigneeId: string | null): void => {
  const allowed =
    actor.role === 'organization_admin' ||
    actor.role === 'incident_manager' ||
    (actor.role === 'responder' && taskAssigneeId === actor.id);
  if (!allowed) throw new IncidentActionForbiddenError();
};

/** Task assignment is coordination, like incident assignment. */
export const assertCanAssignTask = (actor: IncidentActor): void => {
  if (actor.role !== 'organization_admin' && actor.role !== 'incident_manager') {
    throw new IncidentActionForbiddenError();
  }
};

/** Assignment declares ownership; only coordinators may hand incidents around. */
export const assertCanAssignIncident = (actor: IncidentActor): void => {
  if (actor.role !== 'organization_admin' && actor.role !== 'incident_manager') {
    throw new IncidentActionForbiddenError();
  }
};

/** Archiving is administrative housekeeping: assignment does not grant it. */
export const assertCanArchiveIncident = (actor: IncidentActor): void => {
  if (actor.role !== 'organization_admin' && actor.role !== 'incident_manager') {
    throw new IncidentActionForbiddenError();
  }
};
