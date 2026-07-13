import { z } from 'zod';
import { objectIdSchema } from './incidents.js';

export const membershipRoles = [
  'organization_admin',
  'incident_manager',
  'responder',
  'viewer',
] as const;
export type MembershipRole = (typeof membershipRoles)[number];

const emailSchema = z.email().trim().toLowerCase().max(254);
const passwordSchema = z.string().min(10).max(128);
const displayNameSchema = z.string().trim().min(1).max(120);

export const signUpRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  organizationName: z.string().trim().min(2).max(120),
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const switchOrganizationRequestSchema = z.object({
  organizationId: objectIdSchema,
});
export type SwitchOrganizationRequest = z.infer<typeof switchOrganizationRequestSchema>;

export const acceptInvitationRequestSchema = z.object({
  token: z.string().min(20).max(256),
  displayName: displayNameSchema.optional(),
  password: passwordSchema.optional(),
});
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationRequestSchema>;

export const createInvitationRequestSchema = z.object({
  email: emailSchema,
  role: z.enum(membershipRoles),
});
export type CreateInvitationRequest = z.infer<typeof createInvitationRequestSchema>;

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(20).max(256),
  password: passwordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const membershipSummarySchema = z.object({
  organizationId: z.string(),
  organizationName: z.string(),
  role: z.enum(membershipRoles),
});
export type MembershipSummary = z.infer<typeof membershipSummarySchema>;

/** Access token travels in the body; the refresh token only ever in an httpOnly cookie. */
export const authSessionResponseSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresInSeconds: z.number().int().positive(),
  user: authUserSchema,
  activeOrganization: membershipSummarySchema,
  memberships: z.array(membershipSummarySchema),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const meResponseSchema = z.object({
  user: authUserSchema,
  activeOrganization: membershipSummarySchema,
  memberships: z.array(membershipSummarySchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const invitationStatuses = ['pending', 'accepted', 'revoked'] as const;

export const invitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(membershipRoles),
  status: z.enum(invitationStatuses),
  expiresAt: z.string(),
  createdAt: z.string(),
  /** Whether the invitation mail was delivered; 'failed' invites a resend. */
  mailStatus: z.enum(['sent', 'failed']),
  /** Present only in create/resend responses so an admin can share it directly. */
  inviteUrl: z.string().optional(),
});
export type Invitation = z.infer<typeof invitationSchema>;

export const invitationListResponseSchema = z.object({
  items: z.array(invitationSchema),
});
export type InvitationListResponse = z.infer<typeof invitationListResponseSchema>;

export const membershipStatuses = ['active', 'inactive'] as const;

export const organizationMemberSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  email: z.string(),
  role: z.enum(membershipRoles),
  status: z.enum(membershipStatuses),
});
export type OrganizationMember = z.infer<typeof organizationMemberSchema>;

export const memberListResponseSchema = z.object({
  items: z.array(organizationMemberSchema),
});
export type MemberListResponse = z.infer<typeof memberListResponseSchema>;

export const updateMemberRoleRequestSchema = z.object({
  role: z.enum(membershipRoles),
});
export type UpdateMemberRoleRequest = z.infer<typeof updateMemberRoleRequestSchema>;
