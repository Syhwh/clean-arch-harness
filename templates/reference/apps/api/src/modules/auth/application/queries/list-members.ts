import type {
  MembershipRepository,
  OrganizationMemberView,
} from '../ports/identity.repository.js';

export interface ListMembersQuery {
  organizationId: string;
}

/** Any authenticated member may see the roster — assignee pickers need it. */
export const createListMembers =
  (memberships: MembershipRepository) =>
  async (query: ListMembersQuery): Promise<OrganizationMemberView[]> =>
    memberships.listMembersOfOrganization(query.organizationId);

export type ListMembers = ReturnType<typeof createListMembers>;
