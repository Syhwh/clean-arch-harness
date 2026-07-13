import type { MembershipRole } from '@incidentflow/contracts';
import {
  AlreadyMemberError,
  InvitationPendingExistsError,
} from '../errors/auth.errors.js';
import type { MembershipRepository, UserAccountRepository } from '../ports/identity.repository.js';
import type { InvitationRecord, InvitationRepository } from '../ports/invitation.repository.js';
import type { MailSender } from '../../../../shared/mail/mail.port.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { Clock } from '../ports/system.js';
import { assertCanManageInvitations } from '../policies/invitation.policy.js';

export interface CreateInvitationCommand {
  organizationId: string;
  actorId: string;
  actorRole: MembershipRole;
  email: string;
  role: MembershipRole;
}

interface CreateInvitationDependencies {
  invitations: InvitationRepository;
  userAccounts: UserAccountRepository;
  memberships: MembershipRepository;
  opaqueTokens: OpaqueTokenService;
  mailSender: MailSender;
  clock: Clock;
  invitationTtlMs: number;
  webAppUrl: string;
}

export interface CreatedInvitation {
  invitation: InvitationRecord;
  inviteUrl: string;
}

export const createCreateInvitation =
  (dependencies: CreateInvitationDependencies) =>
  async (command: CreateInvitationCommand): Promise<CreatedInvitation> => {
    assertCanManageInvitations(command.actorRole);
    const email = command.email.trim().toLowerCase();

    // Organization name for the mail comes from the actor's own membership,
    // resolved server-side — never from client input.
    const actorMembership = await dependencies.memberships.findActiveForOrganization(
      command.actorId,
      command.organizationId,
    );
    const organizationName = actorMembership?.organizationName ?? 'your organization';

    const existingUser = await dependencies.userAccounts.findByEmailWithCredentials(email);
    if (existingUser) {
      const membership = await dependencies.memberships.findActiveForOrganization(
        existingUser.id,
        command.organizationId,
      );
      if (membership) throw new AlreadyMemberError();
    }

    if (await dependencies.invitations.hasPending(command.organizationId, email)) {
      throw new InvitationPendingExistsError();
    }

    const token = dependencies.opaqueTokens.generate();
    const expiresAt = new Date(
      dependencies.clock.now().getTime() + dependencies.invitationTtlMs,
    );
    const invitation = await dependencies.invitations.create({
      organizationId: command.organizationId,
      email,
      role: command.role,
      tokenHash: token.hash,
      expiresAt,
      invitedBy: command.actorId,
    });

    const inviteUrl = `${dependencies.webAppUrl}/accept-invitation?token=${token.token}`;
    let mailStatus: 'sent' | 'failed' = 'sent';
    try {
      await dependencies.mailSender.sendInvitation({
        to: email,
        organizationName,
        role: command.role,
        inviteUrl,
        expiresAt,
      });
    } catch {
      // Delivery failure must not lose the invitation: the caller still gets
      // the link to share manually, and the recorded status invites a resend.
      mailStatus = 'failed';
      await dependencies.invitations.setMailStatus(invitation.id, 'failed');
    }

    return { invitation: { ...invitation, mailStatus }, inviteUrl };
  };

export type CreateInvitation = ReturnType<typeof createCreateInvitation>;
