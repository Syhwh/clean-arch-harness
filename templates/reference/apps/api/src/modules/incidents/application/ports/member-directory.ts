/**
 * Anti-corruption port to the memberships context: incidents only need to
 * know whether a user is currently an active member of an organization.
 */
export interface MemberDirectory {
  isActiveMember(userId: string, organizationId: string): Promise<boolean>;
  /** Subset of the given user ids that are active members of the organization. */
  filterActiveMembers(userIds: string[], organizationId: string): Promise<string[]>;
}
