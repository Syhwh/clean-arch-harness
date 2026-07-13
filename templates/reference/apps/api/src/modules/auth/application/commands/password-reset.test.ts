import { describe, expect, it, vi } from 'vitest';
import { createRequestPasswordReset, createResetPassword } from './password-reset.js';
import type { MailSender } from '../../../../shared/mail/mail.port.js';
import {
  FakeOpaqueTokens,
  FakePasswordResets,
  FakePasswordResetUnitOfWork,
  FakePasswordHasher,
  FakeRefreshSessions,
  FakeUserAccounts,
  fixedClock,
} from '../testing/fakes.js';

const mailSender = (): MailSender => ({
  sendInvitation: vi.fn(),
  sendPasswordReset: vi.fn().mockResolvedValue(undefined),
  sendNotification: vi.fn(),
});

const setup = () => {
  const userAccounts = new FakeUserAccounts([
    {
      id: 'user-1',
      email: 'admin@example.com',
      displayName: 'Alex Admin',
      passwordHash: 'hashed:old-password',
    },
  ]);
  const passwordResets = new FakePasswordResets();
  const refreshSessions = new FakeRefreshSessions();
  const mail = mailSender();
  const clock = fixedClock('2026-02-01T00:00:00Z');

  const request = createRequestPasswordReset({
    userAccounts,
    passwordResets,
    opaqueTokens: new FakeOpaqueTokens(),
    mailSender: mail,
    clock,
    resetTokenTtlMs: 60 * 60 * 1_000,
    webAppUrl: 'http://localhost:5173',
  });
  const reset = createResetPassword({
    passwordResets,
    unitOfWork: new FakePasswordResetUnitOfWork(passwordResets, userAccounts, refreshSessions),
    passwordHasher: new FakePasswordHasher(),
    opaqueTokens: new FakeOpaqueTokens(),
    clock,
  });

  return { request, reset, userAccounts, passwordResets, refreshSessions, mail };
};

describe('password reset', () => {
  it('stores a hashed token and mails the raw link for known accounts', async () => {
    const { request, passwordResets, mail } = setup();

    await request({ email: 'Admin@Example.com' });

    expect(passwordResets.tokens[0]).toMatchObject({
      userId: 'user-1',
      tokenHash: 'hash:token-1',
      expiresAt: new Date('2026-02-01T01:00:00Z'),
    });
    expect(mail.sendPasswordReset).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'admin@example.com',
        resetUrl: 'http://localhost:5173/reset-password?token=token-1',
      }),
    );
  });

  it('gives strangers the same silence — no token, no mail, no error', async () => {
    const { request, passwordResets, mail } = setup();

    await expect(request({ email: 'nobody@example.com' })).resolves.toBeUndefined();

    expect(passwordResets.tokens).toHaveLength(0);
    expect(mail.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('resets the password, consumes the token, and revokes every session', async () => {
    const { request, reset, userAccounts, refreshSessions } = setup();
    refreshSessions.sessions.push({
      id: 's-1',
      familyId: 'f-1',
      tokenHash: 'hash:session',
      userId: 'user-1',
      organizationId: 'organization-1',
      membershipId: 'm-1',
      expiresAt: new Date('2026-03-01T00:00:00Z'),
      rotatedAt: null,
      revokedAt: null,
    });
    await request({ email: 'admin@example.com' });

    await reset({ token: 'token-1', password: 'brand-new-password' });

    expect(userAccounts.users[0]?.passwordHash).toBe('hashed:brand-new-password');
    expect(refreshSessions.sessions[0]?.revokedAt).not.toBeNull();

    // Single use: the same link cannot reset twice.
    await expect(
      reset({ token: 'token-1', password: 'another-password!' }),
    ).rejects.toMatchObject({ code: 'AUTH_RESET_INVALID' });
  });

  it('does not burn the token when the reset cannot complete', async () => {
    const { request, reset, userAccounts, passwordResets } = setup();
    await request({ email: 'admin@example.com' });
    // Simulate the target account disappearing between request and reset.
    userAccounts.users.length = 0;

    await expect(
      reset({ token: 'token-1', password: 'brand-new-password' }),
    ).rejects.toThrow(/no longer exists/);
    // Atomicity: the failed attempt rolled the consumption back.
    expect(passwordResets.tokens[0]?.usedAt).toBeNull();
  });

  it('rejects unknown and expired tokens', async () => {
    const { request, reset, passwordResets } = setup();
    await request({ email: 'admin@example.com' });
    const token = passwordResets.tokens[0];
    if (token) token.expiresAt = new Date('2026-01-31T23:59:59Z');

    await expect(
      reset({ token: 'token-1', password: 'brand-new-password' }),
    ).rejects.toMatchObject({ code: 'AUTH_RESET_INVALID' });
    await expect(
      reset({ token: 'never-issued', password: 'brand-new-password' }),
    ).rejects.toMatchObject({ code: 'AUTH_RESET_INVALID' });
  });
});
