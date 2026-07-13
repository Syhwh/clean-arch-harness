import type { MembershipRole } from '@incidentflow/contracts';
import type { InvitationRecord, InvitationRepository } from '../ports/invitation.repository.js';
import { assertCanManageInvitations } from '../policies/invitation.policy.js';

export interface ListInvitationsQuery {
  organizationId: string;
  actorRole: MembershipRole;
}

export const createListInvitations =
  (invitations: InvitationRepository) =>
  async (query: ListInvitationsQuery): Promise<InvitationRecord[]> => {
    assertCanManageInvitations(query.actorRole);
    return invitations.listForOrganization(query.organizationId);
  };

export type ListInvitations = ReturnType<typeof createListInvitations>;
