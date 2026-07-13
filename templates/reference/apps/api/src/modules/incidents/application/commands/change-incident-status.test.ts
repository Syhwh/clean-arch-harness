import { describe, expect, it, vi } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { IncidentTransitionUnitOfWork } from '../ports/incident-transition.unit-of-work.js';
import { createChangeIncidentStatus } from './change-incident-status.js';

const openIncident: Incident = {
  id: 'incident-1',
  version: 3,
  organizationId: 'organization-1',
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'open',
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
    commitTransition: vi.fn(async ({ incident: changed }) => ({
      ...changed,
      version: changed.version + 1,
    })),
  };

  return {
    incidentRepository,
    unitOfWork,
    clock: { now: () => new Date('2026-01-02T00:00:00Z') },
    ids: { next: () => 'event-1' },
  };
};

describe('change incident status command', () => {
  it('commits a valid transition with an incident.status-changed event', async () => {
    const deps = dependencies(openIncident);
    const changeStatus = createChangeIncidentStatus(deps);

    const result = await changeStatus({
      incidentId: 'incident-1',
      organizationId: 'organization-1',
      actorId: 'user-2',
      actorRole: 'responder',
      targetStatus: 'investigating',
    });

    expect(deps.unitOfWork.commitTransition).toHaveBeenCalledWith({
      incident: expect.objectContaining({ status: 'investigating' }),
      expectedVersion: 3,
      previousStatus: 'open',
      event: {
        eventId: 'event-1',
        type: 'incident.status-changed',
        schemaVersion: 1,
        occurredAt: new Date('2026-01-02T00:00:00Z'),
        data: {
          incidentId: 'incident-1',
          organizationId: 'organization-1',
          actorId: 'user-2',
          previousStatus: 'open',
          newStatus: 'investigating',
        },
      },
    });
    expect(result).toMatchObject({ status: 'investigating', version: 4 });
  });

  it('refuses to reach resolved through the generic transition', async () => {
    const deps = dependencies(openIncident);
    const changeStatus = createChangeIncidentStatus(deps);

    await expect(
      changeStatus({
        incidentId: 'incident-1',
        organizationId: 'organization-1',
        actorId: 'user-2',
        actorRole: 'responder',
        targetStatus: 'resolved',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_STATUS_CHANGE_NOT_SUPPORTED' });
    expect(deps.incidentRepository.findById).not.toHaveBeenCalled();
  });

  it('propagates domain transition rules', async () => {
    const deps = dependencies(openIncident);
    const changeStatus = createChangeIncidentStatus(deps);

    await expect(
      changeStatus({
        incidentId: 'incident-1',
        organizationId: 'organization-1',
        actorId: 'user-2',
        actorRole: 'responder',
        targetStatus: 'mitigated',
      }),
    ).rejects.toMatchObject({ name: 'InvalidIncidentTransitionError' });
    expect(deps.unitOfWork.commitTransition).not.toHaveBeenCalled();
  });

  it('forbids unassigned responders and viewers', async () => {
    const deps = dependencies(openIncident);
    const changeStatus = createChangeIncidentStatus(deps);

    await expect(
      changeStatus({
        incidentId: 'incident-1',
        organizationId: 'organization-1',
        actorId: 'someone-else',
        actorRole: 'responder',
        targetStatus: 'investigating',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });

    await expect(
      changeStatus({
        incidentId: 'incident-1',
        organizationId: 'organization-1',
        actorId: 'user-2',
        actorRole: 'viewer',
        targetStatus: 'investigating',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });
  });

  it('reports not found for incidents outside the organization', async () => {
    const deps = dependencies(null);
    const changeStatus = createChangeIncidentStatus(deps);

    await expect(
      changeStatus({
        incidentId: 'missing',
        organizationId: 'organization-1',
        actorId: 'user-2',
        actorRole: 'incident_manager',
        targetStatus: 'investigating',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_NOT_FOUND' });
  });
});
