import nodemailer from 'nodemailer';
import type {
  InvitationMail,
  MailSender,
  NotificationMail,
  PasswordResetMail,
} from './mail.port.js';

/** The slice of a nodemailer transporter this adapter needs — injectable in tests. */
export interface MailTransporter {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
}

export class SmtpMailSender implements MailSender {
  public constructor(
    private readonly transporter: MailTransporter,
    private readonly from: string,
  ) {}

  static fromUrl(smtpUrl: string, from: string): SmtpMailSender {
    return new SmtpMailSender(nodemailer.createTransport(smtpUrl), from);
  }

  async sendInvitation(mail: InvitationMail): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: mail.to,
      subject: `You are invited to ${mail.organizationName} on IncidentFlow`,
      text: [
        `You have been invited to join ${mail.organizationName} as ${mail.role}.`,
        '',
        `Accept the invitation: ${mail.inviteUrl}`,
        `The link expires ${mail.expiresAt.toISOString()}.`,
      ].join('\n'),
    });
  }

  async sendPasswordReset(mail: PasswordResetMail): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: mail.to,
      subject: 'Reset your IncidentFlow password',
      text: [
        'A password reset was requested for your account.',
        '',
        `Reset it here: ${mail.resetUrl}`,
        `The link expires ${mail.expiresAt.toISOString()}.`,
        'If you did not request this, you can ignore this email.',
      ].join('\n'),
    });
  }

  async sendNotification(mail: NotificationMail): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.body,
    });
  }
}
