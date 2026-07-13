import { describe, expect, it } from 'vitest';
import {
  createChangeMemberRole,
  createDeactivateMember,
  createReactivateMember,
} from './manage-member.js';
import {
  FakeMemberManagement,
  FakeMemberships,
  FakeRefreshSessions,
  fixedClock,
  memberView,
  type FakeMembershipRecord,
} from '../testing/fakes.js';

const records = (): FakeMembershipRecord[] => [
  memberView({ userId: 'user-admin', membershipId: 'm-1', role: 'organization_admin' }),
  memberView({ userId: 'user-responder', membershipId: 'm-2', role: 'responder' }),
  memberView({
    userId: 'user-inactive',
    membershipId: 'm-3',
    role: 'viewer',
    status: 'inactive',
  } as FakeMembershipRecord),
];

const setup = (views = records()) => {
  const memberships = new FakeMemberships(views);
  const refreshSessions = new FakeRefreshSessions();
  const deps = {
    memberships,
    memberManagement: new FakeMemberManagement(memberships),
    refreshSessions,
    clock: fixedClock('2026-02-01T00:00:00Z'),
  };

  return {
    memberships,
    refreshSessions,
    changeRole: createChangeMemberRole(deps),
    deactivate: createDeactivateMember(deps),
    reactivate: createReactivateMember(deps),
  };
};

const asAdmin = {
  organizationId: 'organization-1',
  actorId: 'user-admin',
  actorRole: 'organization_admin' as const,
};

describe('member management commands', () => {
  it('promotes a responder to incident manager', async () => {
    const { changeRole, memberships } = setup();

    await changeRole({ ...asAdmin, targetUserId: 'user-responder', role: 'incident_manager' });

    expect(await memberships.findMember('user-responder', 'organization-1')).toMatchObject({
      role: 'incident_manager',
      status: 'active',
    });
  });

  it('is admin-only and never self-service', async () => {
    const { changeRole, deactivate } = setup();

    await expect(
      changeRole({
        ...asAdmin,
        actorRole: 'incident_manager',
        targetUserId: 'user-responder',
        role: 'viewer',
      }),
    ).rejects.toMatchObject({ code: 'MEMBER_MANAGEMENT_FORBIDDEN' });

    await expect(
      deactivate({ ...asAdmin, targetUserId: 'user-admin' }),
    ).rejects.toMatchObject({ code: 'MEMBER_SELF_ACTION' });
  });

  it('refuses to demote or deactivate the last active admin', async () => {
    const views = [
      memberView({ userId: 'user-admin', membershipId: 'm-1', role: 'organization_admin' }),
      memberView({ userId: 'user-admin-2', membershipId: 'm-4', role: 'organization_admin' }),
    ];
    const { changeRole, memberships } = setup(views);

    // Two admins: demoting one is fine.
    await changeRole({ ...asAdmin, targetUserId: 'user-admin-2', role: 'viewer' });
    expect((await memberships.findMember('user-admin-2', 'organization-1'))?.role).toBe(
      'viewer',
    );

    // Now user-admin is the only active admin; the other admin cannot be touched.
    const single = setup([
      memberView({ userId: 'user-admin', membershipId: 'm-1', role: 'organization_admin' }),
      memberView({ userId: 'user-other', membershipId: 'm-2', role: 'organization_admin' }),
    ]);
    await single.deactivate({ ...asAdmin, targetUserId: 'user-other' });
    await expect(
      single.reactivate({
        organizationId: 'organization-1',
        actorId: 'user-other',
        actorRole: 'organization_admin',
        targetUserId: 'user-admin',
      }),
    ).resolves.toBeUndefined();

    const lastAdmin = setup([
      memberView({ userId: 'user-admin', membershipId: 'm-1', role: 'organization_admin' }),
      memberView({ userId: 'user-admin-2', membershipId: 'm-4', role: 'organization_admin' }),
    ]);
    await lastAdmin.deactivate({ ...asAdmin, targetUserId: 'user-admin-2' });
    // user-admin-2 is inactive; user-admin is the last active admin — but the
    // remaining admin acting on someone else must still be possible, and any
    // attempt against the last admin from a second (reactivated) admin fails.
    await lastAdmin.reactivate({ ...asAdmin, targetUserId: 'user-admin-2' });
    await lastAdmin.deactivate({ ...asAdmin, targetUserId: 'user-admin-2' });
    await expect(
      lastAdmin.changeRole({
        organizationId: 'organization-1',
        actorId: 'user-admin-2',
        actorRole: 'organization_admin',
        targetUserId: 'user-admin',
        role: 'viewer',
      }),
    ).rejects.toMatchObject({ code: 'MEMBER_LAST_ADMIN' });
  });

  it('deactivation revokes every session the member holds in the organization', async () => {
    const { deactivate, refreshSessions, memberships } = setup();
    refreshSessions.sessions.push(
      {
        id: 's-1',
        familyId: 'f-1',
        tokenHash: 'hash:a',
        userId: 'user-responder',
        organizationId: 'organization-1',
        membershipId: 'm-2',
        expiresAt: new Date('2026-03-01T00:00:00Z'),
        rotatedAt: null,
        revokedAt: null,
      },
      {
        id: 's-2',
        familyId: 'f-2',
        tokenHash: 'hash:b',
        userId: 'user-responder',
        organizationId: 'organization-1',
        membershipId: 'm-2',
        expiresAt: new Date('2026-03-01T00:00:00Z'),
        rotatedAt: null,
        revokedAt: null,
      },
    );

    await deactivate({ ...asAdmin, targetUserId: 'user-responder' });

    expect(await memberships.findMember('user-responder', 'organization-1')).toMatchObject({
      role: 'responder',
      status: 'inactive',
    });
    expect(refreshSessions.sessions.every((session) => session.revokedAt !== null)).toBe(true);
  });

  it('reactivates an inactive member', async () => {
    const { reactivate, memberships } = setup();

    await reactivate({ ...asAdmin, targetUserId: 'user-inactive' });

    expect(await memberships.findMember('user-inactive', 'organization-1')).toMatchObject({
      role: 'viewer',
      status: 'active',
    });
  });

  it('answers 404-shaped errors for strangers', async () => {
    const { changeRole } = setup();

    await expect(
      changeRole({ ...asAdmin, targetUserId: 'user-stranger', role: 'viewer' }),
    ).rejects.toMatchObject({ code: 'MEMBER_NOT_FOUND' });
  });
});
