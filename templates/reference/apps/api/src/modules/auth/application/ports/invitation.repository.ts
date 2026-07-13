import type { MembershipRole } from '@incidentflow/contracts';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export interface InvitationRecord {
  id: string;
  organizationId: string;
  email: string;
  role: MembershipRole;
  status: InvitationStatus;
  tokenHash: string;
  expiresAt: Date;
  invitedBy: string;
  createdAt: Date;
  mailStatus: 'sent' | 'failed';
}

export interface InvitationRepository {
  create(input: {
    organizationId: string;
    email: string;
    role: MembershipRole;
    tokenHash: string;
    expiresAt: Date;
    invitedBy: string;
  }): Promise<InvitationRecord>;
  findPendingByTokenHash(
    tokenHash: string,
  ): Promise<(InvitationRecord & { organizationName: string }) | null>;
  hasPending(organizationId: string, email: string): Promise<boolean>;
  /** Returns false when no pending invitation matches in this organization. */
  revoke(invitationId: string, organizationId: string, revokedAt: Date): Promise<boolean>;
  listForOrganization(organizationId: string): Promise<InvitationRecord[]>;
  setMailStatus(invitationId: string, mailStatus: 'sent' | 'failed'): Promise<void>;
  /**
   * Replaces the token of a still-pending invitation (resend): the old link
   * stops working, the expiry restarts. Null when not pending in this org.
   */
  rotateToken(
    invitationId: string,
    organizationId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<InvitationRecord | null>;
}
