import { describe, expect, it } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentReportUnitOfWork } from '../ports/incident-report.unit-of-work.js';
import { createReportIncident } from './report-incident.js';

type CommitInput = Parameters<IncidentReportUnitOfWork['commitReport']>[0];

const createdAt = new Date('2026-01-01T00:00:00Z');

const fakeUnitOfWork = () => {
  const commits: CommitInput[] = [];
  const builtEvents: unknown[] = [];
  const unitOfWork: IncidentReportUnitOfWork = {
    commitReport: async (input) => {
      commits.push(input);
      const created: Incident = {
        ...input.incident,
        assigneeId: input.incident.assigneeId ?? null,
        id: 'incident-1',
        version: 0,
        status: 'open',
        createdAt,
        updatedAt: createdAt,
        archivedAt: null,
      };
      builtEvents.push(input.buildEvent(created));
      return created;
    },
  };

  return { unitOfWork, commits, builtEvents };
};

const dependencies = (assigneeIsActiveMember = true) => ({
  ...fakeUnitOfWork(),
  memberDirectory: {
    isActiveMember: async () => assigneeIsActiveMember,
    filterActiveMembers: async () => [],
  },
  clock: { now: () => new Date('2026-01-01T00:00:05Z') },
  ids: { next: () => 'event-1' },
});

describe('report incident command', () => {
  it('derives organization and creator fields from trusted command context', async () => {
    const deps = dependencies();
    const reportIncident = createReportIncident(deps);

    await reportIncident({
      organizationId: 'organization-1',
      actorId: 'user-1',
      actorRole: 'responder',
      title: 'API unavailable',
      description: 'Public requests are failing.',
      severity: 'critical',
      affectedService: 'api',
    });

    expect(deps.commits).toHaveLength(1);
    expect(deps.commits[0]?.incident).toEqual({
      organizationId: 'organization-1',
      createdBy: 'user-1',
      title: 'API unavailable',
      description: 'Public requests are failing.',
      severity: 'critical',
      affectedService: 'api',
      assigneeId: null,
    });
  });

  it('builds a versioned incident.reported event from the created incident', async () => {
    const deps = dependencies();
    const reportIncident = createReportIncident(deps);

    const incident = await reportIncident({
      organizationId: 'organization-1',
      actorId: 'user-1',
      actorRole: 'responder',
      title: 'API unavailable',
      description: 'Public requests are failing.',
      severity: 'critical',
      affectedService: 'api',
    });

    expect(incident.id).toBe('incident-1');
    expect(deps.builtEvents).toEqual([
      {
        eventId: 'event-1',
        type: 'incident.reported',
        schemaVersion: 1,
        occurredAt: new Date('2026-01-01T00:00:05Z'),
        data: {
          incidentId: 'incident-1',
          organizationId: 'organization-1',
          actorId: 'user-1',
          severity: 'critical',
          initialStatus: 'open',
        },
      },
    ]);
  });

  it('rejects assignees who are not active members of the organization', async () => {
    const deps = dependencies(false);
    const reportIncident = createReportIncident(deps);

    await expect(
      reportIncident({
        organizationId: 'organization-1',
        actorId: 'user-1',
        actorRole: 'incident_manager',
        title: 'API unavailable',
        description: 'Public requests are failing.',
        severity: 'critical',
        affectedService: 'api',
        assigneeId: 'user-outsider',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ASSIGNEE_NOT_ELIGIBLE' });
    expect(deps.commits).toHaveLength(0);
  });

  it('refuses read-only viewers', async () => {
    const deps = dependencies();
    const reportIncident = createReportIncident(deps);

    await expect(
      reportIncident({
        organizationId: 'organization-1',
        actorId: 'user-1',
        actorRole: 'viewer',
        title: 'API unavailable',
        description: 'Public requests are failing.',
        severity: 'critical',
        affectedService: 'api',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });
    expect(deps.commits).toHaveLength(0);
  });
});
