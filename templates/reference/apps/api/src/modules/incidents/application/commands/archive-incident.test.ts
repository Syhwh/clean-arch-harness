import { describe, expect, it, vi } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { IncidentArchiveUnitOfWork } from '../ports/incident-archive.unit-of-work.js';
import { createArchiveIncident, createUnarchiveIncident } from './archive-incident.js';

const baseIncident: Incident = {
  id: 'incident-1',
  version: 4,
  organizationId: 'organization-1',
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'resolved',
  affectedService: 'api',
  assigneeId: null,
  createdBy: 'user-1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  archivedAt: null,
};

const dependencies = (incident: Incident | null) => ({
  incidentRepository: {
    findById: vi.fn().mockResolvedValue(incident),
  } satisfies IncidentRepository,
  unitOfWork: {
    commitArchiveState: vi.fn(async ({ incident: changed }) => changed),
  } satisfies IncidentArchiveUnitOfWork,
  clock: { now: () => new Date('2026-01-05T00:00:00Z') },
  ids: { next: () => 'event-1' },
});

const command = {
  incidentId: 'incident-1',
  organizationId: 'organization-1',
  actorId: 'user-1',
  actorRole: 'incident_manager' as const,
};

describe('archive incident command', () => {
  it('archives a resolved incident with an incident.archived event', async () => {
    const deps = dependencies(baseIncident);
    const archive = createArchiveIncident(deps);

    const result = await archive(command);

    expect(deps.unitOfWork.commitArchiveState).toHaveBeenCalledWith({
      incident: expect.objectContaining({ archivedAt: new Date('2026-01-05T00:00:00Z') }),
      expectedVersion: 4,
      expectArchived: false,
      event: expect.objectContaining({
        type: 'incident.archived',
        schemaVersion: 1,
        data: expect.objectContaining({ incidentId: 'incident-1', status: 'resolved' }),
      }),
    });
    expect(result.archivedAt).toEqual(new Date('2026-01-05T00:00:00Z'));
  });

  it('refuses to archive incidents that are not resolved', async () => {
    const deps = dependencies({ ...baseIncident, status: 'open' });
    const archive = createArchiveIncident(deps);

    await expect(archive(command)).rejects.toMatchObject({
      name: 'IncidentNotArchivableError',
    });
    expect(deps.unitOfWork.commitArchiveState).not.toHaveBeenCalled();
  });

  it('is limited to admins and incident managers', async () => {
    const deps = dependencies(baseIncident);
    const archive = createArchiveIncident(deps);

    await expect(archive({ ...command, actorRole: 'responder' })).rejects.toMatchObject({
      code: 'INCIDENT_ACTION_FORBIDDEN',
    });
  });

  it('unarchives back to an active resolved incident', async () => {
    const archivedIncident = { ...baseIncident, archivedAt: new Date('2026-01-02T00:00:00Z') };
    const deps = dependencies(archivedIncident);
    const unarchive = createUnarchiveIncident(deps);

    const result = await unarchive(command);

    expect(deps.unitOfWork.commitArchiveState).toHaveBeenCalledWith(
      expect.objectContaining({
        expectArchived: true,
        event: expect.objectContaining({ type: 'incident.unarchived' }),
      }),
    );
    expect(result.archivedAt).toBeNull();
  });

  it('refuses to unarchive an incident that is not archived', async () => {
    const deps = dependencies(baseIncident);
    const unarchive = createUnarchiveIncident(deps);

    await expect(unarchive(command)).rejects.toMatchObject({
      name: 'IncidentNotArchivedError',
    });
  });
});
