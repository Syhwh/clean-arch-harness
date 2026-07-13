import { describe, expect, it, vi } from 'vitest';
import { createAcceptInvitation } from './accept-invitation.js';
import type { AcceptInvitationUnitOfWork } from '../ports/accept-invitation.unit-of-work.js';
import {
  FakeInvitations,
  FakeMemberships,
  FakeOpaqueTokens,
  FakePasswordHasher,
  FakeRefreshSessions,
  FakeUserAccounts,
  fixedClock,
  memberView,
  testSessionIssuer,
} from '../testing/fakes.js';

const setup = (options: { existingUser?: boolean } = {}) => {
  const invitations = new FakeInvitations();
  const refreshSessions = new FakeRefreshSessions();
  const unitOfWork: AcceptInvitationUnitOfWork = {
    commitAccept: vi.fn(async (input) => ({
      user:
        input.user.kind === 'new'
          ? { id: 'user-new', email: input.user.email, displayName: input.user.displayName }
          : { id: input.user.userId, email: 'member@example.com', displayName: 'Member' },
      membership: {
        membershipId: 'membership-9',
        organizationId: input.organizationId,
        organizationName: 'Acme Reliability',
        role: input.role,
      },
    })),
  };

  const acceptInvitation = createAcceptInvitation({
    invitations,
    userAccounts: new FakeUserAccounts(
      options.existingUser
        ? [
            {
              id: 'user-existing',
              email: 'invitee@example.com',
              displayName: 'Existing',
              passwordHash: 'hashed:pw',
            },
          ]
        : [],
    ),
    memberships: new FakeMemberships([memberView({ userId: 'user-new' })]),
    unitOfWork,
    passwordHasher: new FakePasswordHasher(),
    opaqueTokens: new FakeOpaqueTokens(),
    clock: fixedClock('2026-01-02T00:00:00Z'),
    issueSession: testSessionIssuer(new FakeRefreshSessions()),
  });

  const seedInvitation = async (expiresAt = new Date('2026-02-01T00:00:00Z')) =>
    invitations.create({
      organizationId: 'organization-1',
      email: 'invitee@example.com',
      role: 'responder',
      tokenHash: 'hash:invite-token',
      expiresAt,
      invitedBy: 'user-admin',
    });

  return { acceptInvitation, unitOfWork, seedInvitation, refreshSessions };
};

describe('accept invitation command', () => {
  it('creates an account and a session for a new invitee', async () => {
    const { acceptInvitation, unitOfWork, seedInvitation } = setup();
    await seedInvitation();

    const result = await acceptInvitation({
      token: 'invite-token',
      actor: null,
      newUser: { displayName: 'New Person', password: 'secure-password' },
    });

    expect(unitOfWork.commitAccept).toHaveBeenCalledWith(
      expect.objectContaining({
        user: {
          kind: 'new',
          email: 'invitee@example.com',
          displayName: 'New Person',
          passwordHash: 'hashed:secure-password',
        },
      }),
    );
    expect(result.session).not.toBeNull();
    expect(result.membership.role).toBe('responder');
  });

  it('attaches the membership to the signed-in account when emails match', async () => {
    const { acceptInvitation, unitOfWork, seedInvitation } = setup({ existingUser: true });
    await seedInvitation();

    const result = await acceptInvitation({
      token: 'invite-token',
      actor: { userId: 'user-existing' },
      newUser: null,
    });

    expect(unitOfWork.commitAccept).toHaveBeenCalledWith(
      expect.objectContaining({ user: { kind: 'existing', userId: 'user-existing' } }),
    );
    expect(result.session).toBeNull();
  });

  it('refuses a signed-in account whose email does not match the invitation', async () => {
    const { acceptInvitation, seedInvitation } = setup({ existingUser: true });
    await seedInvitation();

    await expect(
      acceptInvitation({ token: 'invite-token', actor: { userId: 'someone-else' }, newUser: null }),
    ).rejects.toMatchObject({ code: 'INVITATION_EMAIL_MISMATCH' });
  });

  it('tells unauthenticated existing users to log in instead', async () => {
    const { acceptInvitation, seedInvitation } = setup({ existingUser: true });
    await seedInvitation();

    await expect(
      acceptInvitation({
        token: 'invite-token',
        actor: null,
        newUser: { displayName: 'X', password: 'secure-password' },
      }),
    ).rejects.toMatchObject({ code: 'AUTH_EMAIL_IN_USE' });
  });

  it('rejects unknown and expired invitations', async () => {
    const { acceptInvitation, seedInvitation } = setup();
    await seedInvitation(new Date('2026-01-01T00:00:00Z'));

    await expect(
      acceptInvitation({ token: 'invite-token', actor: null, newUser: null }),
    ).rejects.toMatchObject({ code: 'INVITATION_INVALID' });
    await expect(
      acceptInvitation({ token: 'never-created', actor: null, newUser: null }),
    ).rejects.toMatchObject({ code: 'INVITATION_INVALID' });
  });

  it('requires account details for a brand-new invitee', async () => {
    const { acceptInvitation, seedInvitation } = setup();
    await seedInvitation();

    await expect(
      acceptInvitation({ token: 'invite-token', actor: null, newUser: null }),
    ).rejects.toMatchObject({ code: 'AUTH_NEW_USER_DETAILS_REQUIRED' });
  });
});
