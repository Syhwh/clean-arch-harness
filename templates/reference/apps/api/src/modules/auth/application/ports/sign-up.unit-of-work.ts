import type { AuthUserAccount, MembershipView } from './identity.repository.js';

/**
 * Creates the user, the organization, and the admin membership in one
 * transaction — a signup must never produce a user without an organization.
 * Throws EmailAlreadyInUseError when the email is taken.
 */
export interface SignUpUnitOfWork {
  commitSignUp(input: {
    email: string;
    displayName: string;
    passwordHash: string;
    organizationName: string;
    organizationSlug: string;
  }): Promise<{ user: AuthUserAccount; membership: MembershipView }>;
}
