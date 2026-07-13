import type { MembershipRole } from '@incidentflow/contracts';

export interface AuthUserAccount {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthUserCredentials extends AuthUserAccount {
  passwordHash: string | null;
}

export interface UserAccountRepository {
  findByEmailWithCredentials(email: string): Promise<AuthUserCredentials | null>;
  findById(userId: string): Promise<AuthUserAccount | null>;
  updatePassword(userId: string, passwordHash: string): Promise<boolean>;
}

export interface MembershipView {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  role: MembershipRole;
}

export type MembershipStatus = 'active' | 'inactive';

export interface OrganizationMemberView {
  userId: string;
  displayName: string;
  email: string;
  role: MembershipRole;
  status: MembershipStatus;
}

export interface MembershipRepository {
  listActiveForUser(userId: string): Promise<MembershipView[]>;
  findActiveForOrganization(
    userId: string,
    organizationId: string,
  ): Promise<MembershipView | null>;
  /** Every membership in the organization, active or not. */
  listMembersOfOrganization(organizationId: string): Promise<OrganizationMemberView[]>;
  /** Membership regardless of status; null when the user was never a member. */
  findMember(
    userId: string,
    organizationId: string,
  ): Promise<{ membershipId: string; role: MembershipRole; status: MembershipStatus } | null>;
}
