import { describe, expect, it } from 'vitest';
import { createRefreshSession } from './refresh-session.js';
import {
  FakeMemberships,
  FakeOpaqueTokens,
  FakeRefreshSessions,
  FakeUserAccounts,
  fixedClock,
  memberView,
  testSessionIssuer,
} from '../testing/fakes.js';

const setup = (options: { membershipGone?: boolean } = {}) => {
  const refreshSessions = new FakeRefreshSessions();
  const clock = fixedClock('2026-01-10T00:00:00Z');
  const refresh = createRefreshSession({
    refreshSessions,
    userAccounts: new FakeUserAccounts([
      { id: 'user-1', email: 'admin@example.com', displayName: 'Alex Admin', passwordHash: null },
    ]),
    memberships: new FakeMemberships(options.membershipGone ? [] : [memberView()]),
    opaqueTokens: new FakeOpaqueTokens(),
    clock,
    issueSession: testSessionIssuer(refreshSessions, clock),
  });

  const seedSession = (overrides: Partial<(typeof refreshSessions.sessions)[number]> = {}) => {
    refreshSessions.sessions.push({
      id: 'session-0',
      familyId: 'family-0',
      tokenHash: 'hash:current-token',
      userId: 'user-1',
      organizationId: 'organization-1',
      membershipId: 'membership-1',
      expiresAt: new Date('2026-02-01T00:00:00Z'),
      rotatedAt: null,
      revokedAt: null,
      ...overrides,
    });
  };

  return { refresh, refreshSessions, seedSession };
};

describe('refresh session command', () => {
  it('rotates: consumes the presented token and issues a new one in the same family', async () => {
    const { refresh, refreshSessions, seedSession } = setup();
    seedSession();

    const session = await refresh({ refreshToken: 'current-token' });

    expect(refreshSessions.sessions[0]?.rotatedAt).toEqual(new Date('2026-01-10T00:00:00Z'));
    expect(refreshSessions.sessions[1]).toMatchObject({
      familyId: 'family-0',
      tokenHash: 'hash:token-1',
      rotatedAt: null,
    });
    expect(session.refreshToken).toBe('token-1');
  });

  it('treats reuse of a consumed token as theft and revokes the family', async () => {
    const { refresh, refreshSessions, seedSession } = setup();
    seedSession({ rotatedAt: new Date('2026-01-05T00:00:00Z') });
    seedSession({
      id: 'session-1',
      tokenHash: 'hash:successor-token',
      rotatedAt: null,
    });

    await expect(refresh({ refreshToken: 'current-token' })).rejects.toMatchObject({
      code: 'AUTH_REFRESH_REUSED',
    });
    expect(refreshSessions.sessions.every((session) => session.revokedAt !== null)).toBe(true);
  });

  it('rejects unknown, revoked, and expired tokens', async () => {
    const { refresh, seedSession } = setup();
    seedSession({ revokedAt: new Date('2026-01-05T00:00:00Z') });

    await expect(refresh({ refreshToken: 'current-token' })).rejects.toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });
    await expect(refresh({ refreshToken: 'never-issued' })).rejects.toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });

    const expired = setup();
    expired.seedSession({ expiresAt: new Date('2026-01-09T00:00:00Z') });
    await expect(expired.refresh({ refreshToken: 'current-token' })).rejects.toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });
  });

  it('two concurrent refreshes of one token: exactly one wins, the family dies', async () => {
    const { refresh, refreshSessions, seedSession } = setup();
    seedSession();

    const [first, second] = await Promise.allSettled([
      refresh({ refreshToken: 'current-token' }),
      refresh({ refreshToken: 'current-token' }),
    ]);

    const outcomes = [first, second];
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    const failure = outcomes.find(
      (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
    );
    expect(failure?.reason).toMatchObject({ code: 'AUTH_REFRESH_REUSED' });
    // The reuse revoked the family, successor included.
    expect(
      refreshSessions.sessions.every((session) => session.revokedAt !== null),
    ).toBe(true);
  });

  it('revokes the family when the membership no longer exists', async () => {
    const { refresh, refreshSessions, seedSession } = setup({ membershipGone: true });
    seedSession();

    await expect(refresh({ refreshToken: 'current-token' })).rejects.toMatchObject({
      code: 'AUTH_MEMBERSHIP_REQUIRED',
    });
    expect(refreshSessions.sessions[0]?.revokedAt).not.toBeNull();
  });
});
