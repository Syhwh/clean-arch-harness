import { describe, expect, it, vi } from 'vitest';
import { createResendInvitation } from './resend-invitation.js';
import type { MailSender } from '../../../../shared/mail/mail.port.js';
import {
  FakeInvitations,
  FakeMemberships,
  FakeOpaqueTokens,
  fixedClock,
  memberView,
} from '../testing/fakes.js';

const setup = () => {
  const invitations = new FakeInvitations();
  const mailSender: MailSender = {
    sendInvitation: vi.fn().mockResolvedValue(undefined),
    sendPasswordReset: vi.fn(),
    sendNotification: vi.fn(),
  };
  const resend = createResendInvitation({
    invitations,
    memberships: new FakeMemberships([memberView({ userId: 'user-admin' })]),
    opaqueTokens: new FakeOpaqueTokens(),
    mailSender,
    clock: fixedClock('2026-01-10T00:00:00Z'),
    invitationTtlMs: 72 * 60 * 60 * 1_000,
    webAppUrl: 'http://localhost:5173',
  });

  const seed = () =>
    invitations.create({
      organizationId: 'organization-1',
      email: 'invitee@example.com',
      role: 'responder',
      tokenHash: 'hash:original-token',
      expiresAt: new Date('2026-01-04T00:00:00Z'),
      invitedBy: 'user-admin',
    });

  return { resend, invitations, mailSender, seed };
};

const command = {
  invitationId: 'invitation-1',
  organizationId: 'organization-1',
  actorId: 'user-admin',
  actorRole: 'organization_admin' as const,
};

describe('resend invitation command', () => {
  it('rotates the token (old link dies), restarts expiry, and re-mails', async () => {
    const { resend, invitations, mailSender, seed } = setup();
    await seed();

    const { invitation, inviteUrl } = await resend(command);

    expect(invitations.records[0]?.tokenHash).toBe('hash:token-1');
    expect(invitations.records[0]?.tokenHash).not.toBe('hash:original-token');
    expect(invitations.records[0]?.expiresAt).toEqual(new Date('2026-01-13T00:00:00Z'));
    expect(invitation.mailStatus).toBe('sent');
    expect(inviteUrl).toBe('http://localhost:5173/accept-invitation?token=token-1');
    expect(mailSender.sendInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'invitee@example.com', inviteUrl }),
    );
  });

  it('records a failed resend but still returns the fresh link', async () => {
    const { resend, invitations, mailSender, seed } = setup();
    await seed();
    vi.mocked(mailSender.sendInvitation).mockRejectedValueOnce(new Error('smtp down'));

    const { invitation, inviteUrl } = await resend(command);

    expect(invitation.mailStatus).toBe('failed');
    expect(invitations.records[0]?.mailStatus).toBe('failed');
    expect(inviteUrl).toContain('token=token-1');
  });

  it('is admin-only and refuses non-pending invitations', async () => {
    const { resend, invitations, seed } = setup();
    await seed();

    await expect(resend({ ...command, actorRole: 'responder' })).rejects.toMatchObject({
      code: 'INVITATION_MANAGEMENT_FORBIDDEN',
    });

    await invitations.revoke('invitation-1', 'organization-1', new Date());
    await expect(resend(command)).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
  });
});
