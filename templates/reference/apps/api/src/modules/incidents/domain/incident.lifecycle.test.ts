import { describe, expect, it } from 'vitest';
import type { Incident } from './incident.entity.js';
import {
  ArchivedIncidentError,
  InvalidIncidentTransitionError,
  transitionIncident,
} from './incident.lifecycle.js';

const incident = (overrides: Partial<Incident> = {}): Incident => ({
  id: 'incident-1',
  version: 1,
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
  ...overrides,
});

describe('incident lifecycle', () => {
  it.each([
    ['open', 'investigating'],
    ['investigating', 'mitigated'],
    ['mitigated', 'resolved'],
    ['resolved', 'investigating'],
  ] as const)('allows %s → %s', (currentStatus, requestedStatus) => {
    expect(transitionIncident(incident({ status: currentStatus }), requestedStatus).status).toBe(
      requestedStatus,
    );
  });

  it('rejects a transition that skips lifecycle stages', () => {
    expect(() => transitionIncident(incident(), 'resolved')).toThrow(
      InvalidIncidentTransitionError,
    );
  });

  it('rejects lifecycle changes for archived incidents', () => {
    expect(() =>
      transitionIncident(
        incident({ archivedAt: new Date('2026-01-02T00:00:00Z') }),
        'investigating',
      ),
    ).toThrow(ArchivedIncidentError);
  });
});
