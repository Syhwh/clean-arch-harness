import type { IncidentStatus } from '@incidentflow/contracts';
import type { Incident } from './incident.entity.js';

const allowedTransitions: Readonly<Record<IncidentStatus, readonly IncidentStatus[]>> = {
  open: ['investigating'],
  investigating: ['mitigated'],
  mitigated: ['resolved'],
  resolved: ['investigating'],
};

export class InvalidIncidentTransitionError extends Error {
  public constructor(
    public readonly currentStatus: IncidentStatus,
    public readonly requestedStatus: IncidentStatus,
  ) {
    super(`Incident cannot transition from ${currentStatus} to ${requestedStatus}.`);
    this.name = 'InvalidIncidentTransitionError';
  }
}

export class ArchivedIncidentError extends Error {
  public constructor() {
    super('An archived incident cannot change lifecycle status.');
    this.name = 'ArchivedIncidentError';
  }
}

export class IncidentNotArchivableError extends Error {
  public constructor(public readonly currentStatus: IncidentStatus) {
    super(`Only resolved incidents can be archived; this one is ${currentStatus}.`);
    this.name = 'IncidentNotArchivableError';
  }
}

export class IncidentNotArchivedError extends Error {
  public constructor() {
    super('The incident is not archived.');
    this.name = 'IncidentNotArchivedError';
  }
}

export const transitionIncident = (
  incident: Incident,
  requestedStatus: IncidentStatus,
): Incident => {
  if (incident.archivedAt) throw new ArchivedIncidentError();

  if (!allowedTransitions[incident.status].includes(requestedStatus)) {
    throw new InvalidIncidentTransitionError(incident.status, requestedStatus);
  }

  return { ...incident, status: requestedStatus };
};

/** Assignment marks ownership; archived incidents cannot change hands. */
export const assignIncident = (incident: Incident, assigneeId: string | null): Incident => {
  if (incident.archivedAt) throw new ArchivedIncidentError();

  return { ...incident, assigneeId };
};

/** Archiving is terminal storage, not a lifecycle status: only resolved incidents qualify. */
export const archiveIncident = (incident: Incident, archivedAt: Date): Incident => {
  if (incident.archivedAt) throw new ArchivedIncidentError();
  if (incident.status !== 'resolved') throw new IncidentNotArchivableError(incident.status);

  return { ...incident, archivedAt };
};

export const unarchiveIncident = (incident: Incident): Incident => {
  if (!incident.archivedAt) throw new IncidentNotArchivedError();

  return { ...incident, archivedAt: null };
};
