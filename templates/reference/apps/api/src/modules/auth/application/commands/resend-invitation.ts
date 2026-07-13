import type { MembershipRole } from '@incidentflow/contracts';
import { InvitationNotFoundError } from '../errors/auth.errors.js';
import type { InvitationRepository } from '../ports/invitation.repository.js';
import type { MembershipRepository } from '../ports/identity.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { Clock } from '../ports/system.js';
import type { MailSender } from '../../../../shared/mail/mail.port.js';
import { assertCanManageInvitations } from '../policies/invitation.policy.js';
import type { CreatedInvitation } from './create-invitation.js';

export interface ResendInvitationCommand {
  invitationId: string;
  organizationId: string;
  actorId: string;
  actorRole: MembershipRole;
}

interface ResendInvitationDependencies {
  invitations: InvitationRepository;
  memberships: MembershipRepository;
  opaqueTokens: OpaqueTokenService;
  mailSender: MailSender;
  clock: Clock;
  invitationTtlMs: number;
  webAppUrl: string;
}

/**
 * Rotates a pending invitation's token (the old link stops working, the
 * expiry restarts) and re-sends the mail. This is the recovery path both
 * for failed delivery and for lost links — the raw token is never stored,
 * so a resend is the only way to get a working link again.
 */
export const createResendInvitation =
  (dependencies: ResendInvitationDependencies) =>
  async (command: ResendInvitationCommand): Promise<CreatedInvitation> => {
    assertCanManageInvitations(command.actorRole);

    const token = dependencies.opaqueTokens.generate();
    const expiresAt = new Date(
      dependencies.clock.now().getTime() + dependencies.invitationTtlMs,
    );
    const invitation = await dependencies.invitations.rotateToken(
      command.invitationId,
      command.organizationId,
      token.hash,
      expiresAt,
    );
    if (!invitation) throw new InvitationNotFoundError();

    const actorMembership = await dependencies.memberships.findActiveForOrganization(
      command.actorId,
      command.organizationId,
    );

    const inviteUrl = `${dependencies.webAppUrl}/accept-invitation?token=${token.token}`;
    let mailStatus: 'sent' | 'failed' = 'sent';
    try {
      await dependencies.mailSender.sendInvitation({
        to: invitation.email,
        organizationName: actorMembership?.organizationName ?? 'your organization',
        role: invitation.role,
        inviteUrl,
        expiresAt,
      });
    } catch {
      mailStatus = 'failed';
    }
    await dependencies.invitations.setMailStatus(invitation.id, mailStatus);

    return { invitation: { ...invitation, mailStatus }, inviteUrl };
  };

export type ResendInvitation = ReturnType<typeof createResendInvitation>;
