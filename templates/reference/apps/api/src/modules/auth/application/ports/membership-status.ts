/**
 * Answers whether the membership behind an access token is still active.
 * Consulted on every authenticated request (behind a short cache), so
 * offboarding does not have to wait for the access token to expire.
 */
export interface MembershipStatusChecker {
  isMembershipActive(membershipId: string): Promise<boolean>;
}
