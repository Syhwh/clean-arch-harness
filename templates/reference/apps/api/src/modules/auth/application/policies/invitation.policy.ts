import type { MembershipRole } from '@incidentflow/contracts';
import { InvitationManagementForbiddenError } from '../errors/auth.errors.js';

export const assertCanManageInvitations = (role: MembershipRole): void => {
  if (role !== 'organization_admin') throw new InvitationManagementForbiddenError();
};
