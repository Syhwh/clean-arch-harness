import { describe, expect, it, vi } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';
import type { IncidentTransitionUnitOfWork } from '../ports/incident-transition.unit-of-work.js';
import { createResolveIncident } from './resolve-incident.js';

const mitigatedIncident: Incident = {
  id: 'incident-1',
  version: 7,
  organizationId: 'organization-1',
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'mitigated',
  affectedService: 'api',
  assigneeId: 'user-2',
  createdBy: 'user-1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  archivedAt: null,
};

const dependencies = (incident: Incident | null) => {
  const incidentRepository: IncidentRepository = {
    findById: vi.fn().mockResolvedValue(incident),
  };
  const unitOfWork: IncidentTransitionUnitOfWork = {
    commitTransition: vi.fn(async ({ incident: resolved }) => ({
      ...resolved,
      version: resolved.version + 1,
    })),
  };

  return {
    incidentRepository,
    unitOfWork,
    clock: { now: () => new Date('2026-01-02T00:00:00Z') },
    ids: { next: () => 'event-1' },
  };
};

describe('resolve incident command', () => {
  it('authorizes, transitions, and atomically commits the incident with its event', async () => {
    const deps = dependencies(mitigatedIncident);
    const resolveIncident = createResolveIncident(deps);

    const result = await resolveIncident({
      incidentId: 'incident-1',
      organizationId: 'organization-1',
      actorId: 'user-2',
      actorRole: 'responder',
    });

    expect(deps.incidentRepository.findById).toHaveBeenCalledWith(
      'incident-1',
      'organization-1',
    );
    expect(deps.unitOfWork.commitTransition).toHaveBeenCalledWith({
      incident: expect.objectContaining({ id: 'incident-1', status: 'resolved' }),
      expectedVersion: 7,
      previousStatus: 'mitigated',
      event: {
        eventId: 'event-1',
        type: 'incident.resolved',
        schemaVersion: 1,
        occurredAt: new Date('2026-01-02T00:00:00Z'),
        data: {
          incidentId: 'incident-1',
          organizationId: 'organization-1',
          actorId: 'user-2',
          previousStatus: 'mitigated',
          newStatus: 'resolved',
        },
      },
    });
    expect(result).toMatchObject({ status: 'resolved', version: 8 });
  });

  it('does not commit when the incident is not found in the organization', async () => {
    const deps = dependencies(null);
    const resolveIncident = createResolveIncident(deps);

    await expect(
      resolveIncident({
        incidentId: 'missing',
        organizationId: 'organization-1',
        actorId: 'user-2',
        actorRole: 'responder',
      }),
    ).rejects.toBeInstanceOf(IncidentNotFoundError);
    expect(deps.unitOfWork.commitTransition).not.toHaveBeenCalled();
  });

  it('does not commit when a responder is not assigned to the incident', async () => {
    const deps = dependencies(mitigatedIncident);
    const resolveIncident = createResolveIncident(deps);

    await expect(
      resolveIncident({
        incidentId: 'incident-1',
        organizationId: 'organization-1',
        actorId: 'another-user',
        actorRole: 'responder',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });
    expect(deps.unitOfWork.commitTransition).not.toHaveBeenCalled();
  });
});
