import { describe, expect, it, vi } from 'vitest';
import { assertProductionSafety } from '../../config/env.js';
import { SmtpMailSender } from './smtp-mail-sender.js';

describe('production safety guard', () => {
  const productionBase = {
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: 'a-strong-secret-that-is-long-enough!!',
    MAIL_TRANSPORT: 'smtp' as const,
    SMTP_URL: 'smtp://mailer:587',
  };

  it('accepts a correctly configured production environment', () => {
    expect(() => assertProductionSafety(productionBase)).not.toThrow();
  });

  it('refuses to boot production with the logging mail adapter', () => {
    expect(() =>
      assertProductionSafety({ ...productionBase, MAIL_TRANSPORT: 'log' }),
    ).toThrow(/logging adapter writes invitation and password-reset URLs/);
  });

  it('refuses production without an SMTP url or with the dev JWT secret', () => {
    expect(() =>
      assertProductionSafety({ ...productionBase, SMTP_URL: undefined }),
    ).toThrow(/SMTP_URL/);
    expect(() =>
      assertProductionSafety({
        ...productionBase,
        JWT_ACCESS_SECRET: 'development-only-access-secret-change-me',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('allows the logging adapter outside production but validates smtp config', () => {
    expect(() =>
      assertProductionSafety({
        NODE_ENV: 'development',
        JWT_ACCESS_SECRET: 'development-only-access-secret-change-me',
        MAIL_TRANSPORT: 'log',
      }),
    ).not.toThrow();
    expect(() =>
      assertProductionSafety({
        NODE_ENV: 'development',
        JWT_ACCESS_SECRET: 'x',
        MAIL_TRANSPORT: 'smtp',
      }),
    ).toThrow(/requires SMTP_URL/);
  });
});

describe('smtp mail sender', () => {
  it('renders each mail type through the transporter with the configured from', async () => {
    const transporter = { sendMail: vi.fn().mockResolvedValue({}) };
    const sender = new SmtpMailSender(transporter, 'IncidentFlow <no-reply@x.test>');
    const expiresAt = new Date('2026-03-01T00:00:00Z');

    await sender.sendInvitation({
      to: 'invitee@example.com',
      organizationName: 'Acme',
      role: 'responder',
      inviteUrl: 'http://web/accept-invitation?token=t',
      expiresAt,
    });
    await sender.sendPasswordReset({
      to: 'user@example.com',
      resetUrl: 'http://web/reset-password?token=r',
      expiresAt,
    });
    await sender.sendNotification({
      to: 'user@example.com',
      subject: 'You were assigned "X"',
      body: 'You were assigned "X"\nhttp://web/incidents/1',
    });

    expect(transporter.sendMail).toHaveBeenCalledTimes(3);
    for (const [message] of transporter.sendMail.mock.calls) {
      expect(message.from).toBe('IncidentFlow <no-reply@x.test>');
      expect(message.to).toContain('@example.com');
    }
    expect(transporter.sendMail.mock.calls[0]?.[0].text).toContain(
      'http://web/accept-invitation?token=t',
    );
    expect(transporter.sendMail.mock.calls[1]?.[0].text).toContain(
      'http://web/reset-password?token=r',
    );
  });
});
