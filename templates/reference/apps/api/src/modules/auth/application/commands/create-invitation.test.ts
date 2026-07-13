import { describe, expect, it, vi } from 'vitest';
import { createCreateInvitation } from './create-invitation.js';
import type { MailSender } from '../../../../shared/mail/mail.port.js';
import {
  FakeInvitations,
  FakeMemberships,
  FakeOpaqueTokens,
  FakeUserAccounts,
  fixedClock,
  memberView,
} from '../testing/fakes.js';

const setup = (options: { inviteeAlreadyMember?: boolean } = {}) => {
  const invitations = new FakeInvitations();
  const mailSender: MailSender = {
    sendInvitation: vi.fn().mockResolvedValue(undefined),
    sendPasswordReset: vi.fn().mockResolvedValue(undefined),
    sendNotification: vi.fn().mockResolvedValue(undefined),
  };
  const memberships = new FakeMemberships([
    memberView({ userId: 'user-admin' }),
    ...(options.inviteeAlreadyMember
      ? [memberView({ userId: 'user-invitee', membershipId: 'membership-2', role: 'viewer' as const })]
      : []),
  ]);

  const createInvitation = createCreateInvitation({
    invitations,
    userAccounts: new FakeUserAccounts(
      options.inviteeAlreadyMember
        ? [
            {
              id: 'user-invitee',
              email: 'invitee@example.com',
              displayName: 'Invitee',
              passwordHash: null,
            },
          ]
        : [],
    ),
    memberships,
    opaqueTokens: new FakeOpaqueTokens(),
    mailSender,
    clock: fixedClock(),
    invitationTtlMs: 72 * 60 * 60 * 1_000,
    webAppUrl: 'http://localhost:5173',
  });

  return { createInvitation, invitations, mailSender };
};

const command = {
  organizationId: 'organization-1',
  actorId: 'user-admin',
  actorRole: 'organization_admin' as const,
  email: 'Invitee@Example.com',
  role: 'responder' as const,
};

describe('create invitation command', () => {
  it('stores only the token hash and mails the raw link', async () => {
    const { createInvitation, invitations, mailSender } = setup();

    const { invitation, inviteUrl } = await createInvitation(command);

    expect(invitation).toMatchObject({
      email: 'invitee@example.com',
      role: 'responder',
      status: 'pending',
      tokenHash: 'hash:token-1',
      expiresAt: new Date('2026-01-04T00:00:00Z'),
    });
    expect(inviteUrl).toBe('http://localhost:5173/accept-invitation?token=token-1');
    expect(invitations.records[0]?.tokenHash).not.toContain('token-1:raw');
    expect(mailSender.sendInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'invitee@example.com',
        organizationName: 'Acme Reliability',
        inviteUrl,
      }),
    );
  });

  it('survives a mail failure: invitation persists as failed, link still returned', async () => {
    const { createInvitation, invitations, mailSender } = setup();
    vi.mocked(mailSender.sendInvitation).mockRejectedValueOnce(new Error('smtp down'));

    const { invitation, inviteUrl } = await createInvitation(command);

    expect(invitation.mailStatus).toBe('failed');
    expect(invitations.records[0]?.mailStatus).toBe('failed');
    expect(inviteUrl).toContain('/accept-invitation?token=');
  });

  it('only organization admins may invite', async () => {
    const { createInvitation } = setup();

    await expect(
      createInvitation({ ...command, actorRole: 'incident_manager' }),
    ).rejects.toMatchObject({ code: 'INVITATION_MANAGEMENT_FORBIDDEN' });
  });

  it('rejects invitees who already belong to the organization', async () => {
    const { createInvitation } = setup({ inviteeAlreadyMember: true });

    await expect(createInvitation(command)).rejects.toMatchObject({
      code: 'AUTH_ALREADY_MEMBER',
    });
  });

  it('rejects duplicate pending invitations', async () => {
    const { createInvitation } = setup();

    await createInvitation(command);
    await expect(createInvitation(command)).rejects.toMatchObject({
      code: 'INVITATION_PENDING_EXISTS',
    });
  });
});
