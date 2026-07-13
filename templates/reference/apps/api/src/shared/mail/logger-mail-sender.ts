import type { Logger } from 'pino';
import type {
  InvitationMail,
  MailSender,
  NotificationMail,
  PasswordResetMail,
} from './mail.port.js';

/**
 * Development mail adapter: every message goes to the log instead of an
 * inbox. Production swaps this class for a real provider adapter behind the
 * same port.
 */
export class LoggerMailSender implements MailSender {
  public constructor(private readonly logger: Logger) {}

  async sendInvitation(mail: InvitationMail): Promise<void> {
    this.logger.info(
      {
        mail: 'invitation',
        to: mail.to,
        organization: mail.organizationName,
        role: mail.role,
        inviteUrl: mail.inviteUrl,
        expiresAt: mail.expiresAt,
      },
      'Invitation mail (development stub — share the inviteUrl manually)',
    );
  }

  async sendPasswordReset(mail: PasswordResetMail): Promise<void> {
    this.logger.info(
      {
        mail: 'password-reset',
        to: mail.to,
        resetUrl: mail.resetUrl,
        expiresAt: mail.expiresAt,
      },
      'Password reset mail (development stub — share the resetUrl manually)',
    );
  }

  async sendNotification(mail: NotificationMail): Promise<void> {
    this.logger.info(
      { mail: 'notification', to: mail.to, subject: mail.subject, body: mail.body },
      'Notification mail (development stub)',
    );
  }
}
