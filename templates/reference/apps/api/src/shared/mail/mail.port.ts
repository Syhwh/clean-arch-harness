/**
 * Outbound mail port shared by modules. Pure interfaces — adapters live in
 * shared/mail (development logger) or, in production, a provider package.
 */

export interface InvitationMail {
  to: string;
  organizationName: string;
  role: string;
  inviteUrl: string;
  expiresAt: Date;
}

export interface PasswordResetMail {
  to: string;
  resetUrl: string;
  expiresAt: Date;
}

export interface NotificationMail {
  to: string;
  subject: string;
  body: string;
}

export interface MailSender {
  sendInvitation(mail: InvitationMail): Promise<void>;
  sendPasswordReset(mail: PasswordResetMail): Promise<void>;
  sendNotification(mail: NotificationMail): Promise<void>;
}
