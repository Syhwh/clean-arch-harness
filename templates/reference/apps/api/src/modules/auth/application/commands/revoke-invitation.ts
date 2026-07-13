import type { MembershipRole } from '@incidentflow/contracts';
import { InvitationNotFoundError } from '../errors/auth.errors.js';
import type { InvitationRepository } from '../ports/invitation.repository.js';
import type { Clock } from '../ports/system.js';
import { assertCanManageInvitations } from '../policies/invitation.policy.js';

export interface RevokeInvitationCommand {
  invitationId: string;
  organizationId: string;
  actorRole: MembershipRole;
}

interface RevokeInvitationDependencies {
  invitations: InvitationRepository;
  clock: Clock;
}

export const createRevokeInvitation =
  (dependencies: RevokeInvitationDependencies) =>
  async (command: RevokeInvitationCommand): Promise<void> => {
    assertCanManageInvitations(command.actorRole);

    const revoked = await dependencies.invitations.revoke(
      command.invitationId,
      command.organizationId,
      dependencies.clock.now(),
    );
    if (!revoked) throw new InvitationNotFoundError();
  };

export type RevokeInvitation = ReturnType<typeof createRevokeInvitation>;
