import type { MembershipRole } from '@incidentflow/contracts';
import type { AuthUserAccount, MembershipView } from './identity.repository.js';

export type AcceptingUser =
  | { kind: 'existing'; userId: string }
  | { kind: 'new'; email: string; displayName: string; passwordHash: string };

/**
 * Marks the invitation accepted (guarded on pending status), creates the
 * account when the invitee is new, and creates the membership — atomically,
 * so an invitation can never be consumed without producing its membership.
 */
export interface AcceptInvitationUnitOfWork {
  commitAccept(input: {
    invitationId: string;
    organizationId: string;
    role: MembershipRole;
    user: AcceptingUser;
    acceptedAt: Date;
  }): Promise<{ user: AuthUserAccount; membership: MembershipView }>;
}
