import type { MembershipRole } from '@incidentflow/contracts';
import type { MembershipStatus } from './identity.repository.js';

export type MemberChange =
  | { kind: 'role'; role: MembershipRole }
  | { kind: 'status'; status: MembershipStatus };

/**
 * Applies a member change under a per-organization serialization point.
 * MongoDB transactions are snapshot-isolated, so two concurrent changes
 * that each read "2 active admins" and write different membership documents
 * would BOTH commit (write skew) and could leave zero admins. The adapter
 * must force concurrent transactions on one organization into a write
 * conflict so the losing side retries against committed state — where the
 * last-admin re-check then holds.
 *
 * Returns false when the target membership does not exist; throws
 * LastAdminError when the change would remove the last active admin.
 */
export interface MemberManagementUnitOfWork {
  commitMemberChange(input: {
    organizationId: string;
    targetUserId: string;
    change: MemberChange;
  }): Promise<boolean>;
}
