import { describe, expect, it, vi } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { IncidentAssignmentUnitOfWork } from '../ports/incident-assignment.unit-of-work.js';
import { createAssignIncident } from './assign-incident.js';

const openIncident: Incident = {
  id: 'incident-1',
  version: 2,
  organizationId: 'organization-1',
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'open',
  affectedService: 'api',
  assigneeId: null,
  createdBy: 'user-1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  archivedAt: null,
};

const dependencies = (incident: Incident | null, activeMember = true) => ({
  incidentRepository: {
    findById: vi.fn().mockResolvedValue(incident),
  } satisfies IncidentRepository,
  memberDirectory: {
    isActiveMember: vi.fn().mockResolvedValue(activeMember),
    filterActiveMembers: vi.fn().mockResolvedValue([]),
  },
  unitOfWork: {
    commitAssignment: vi.fn(async ({ incident: changed }) => changed),
  } satisfies IncidentAssignmentUnitOfWork,
  clock: { now: () => new Date('2026-01-02T00:00:00Z') },
  ids: { next: () => 'event-1' },
});

const command = {
  incidentId: 'incident-1',
  organizationId: 'organization-1',
  actorId: 'user-manager',
  actorRole: 'incident_manager' as const,
  assigneeId: 'user-responder',
};

describe('assign incident command', () => {
  it('assigns an active member and commits an incident.assigned event', async () => {
    const deps = dependencies(openIncident);
    const assign = createAssignIncident(deps);

    const result = await assign(command);

    expect(deps.memberDirectory.isActiveMember).toHaveBeenCalledWith(
      'user-responder',
      'organization-1',
    );
    expect(deps.unitOfWork.commitAssignment).toHaveBeenCalledWith({
      incident: expect.objectContaining({ assigneeId: 'user-responder' }),
      expectedVersion: 2,
      event: expect.objectContaining({
        type: 'incident.assigned',
        schemaVersion: 1,
        data: expect.objectContaining({ assigneeId: 'user-responder', status: 'open' }),
      }),
    });
    expect(result.assigneeId).toBe('user-responder');
  });

  it('clears an assignment without consulting the member directory', async () => {
    const deps = dependencies({ ...openIncident, assigneeId: 'user-responder' });
    const assign = createAssignIncident(deps);

    const result = await assign({ ...command, assigneeId: null });

    expect(deps.memberDirectory.isActiveMember).not.toHaveBeenCalled();
    expect(result.assigneeId).toBeNull();
  });

  it('rejects assignees who are not active members of the organization', async () => {
    const deps = dependencies(openIncident, false);
    const assign = createAssignIncident(deps);

    await expect(assign(command)).rejects.toMatchObject({
      code: 'INCIDENT_ASSIGNEE_NOT_ELIGIBLE',
    });
    expect(deps.unitOfWork.commitAssignment).not.toHaveBeenCalled();
  });

  it('is limited to admins and incident managers', async () => {
    const deps = dependencies(openIncident);
    const assign = createAssignIncident(deps);

    await expect(assign({ ...command, actorRole: 'responder' })).rejects.toMatchObject({
      code: 'INCIDENT_ACTION_FORBIDDEN',
    });
    expect(deps.incidentRepository.findById).not.toHaveBeenCalled();
  });

  it('refuses to reassign archived incidents', async () => {
    const deps = dependencies({
      ...openIncident,
      status: 'resolved',
      archivedAt: new Date('2026-01-01T12:00:00Z'),
    });
    const assign = createAssignIncident(deps);

    await expect(assign(command)).rejects.toMatchObject({ name: 'ArchivedIncidentError' });
  });

  it('reports not found for incidents outside the organization', async () => {
    const deps = dependencies(null);
    const assign = createAssignIncident(deps);

    await expect(assign(command)).rejects.toMatchObject({ code: 'INCIDENT_NOT_FOUND' });
  });
});
