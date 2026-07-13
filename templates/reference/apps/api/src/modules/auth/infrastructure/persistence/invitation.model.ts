import { membershipRoles } from '@incidentflow/contracts';
import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const invitationSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      immutable: true,
    },
    email: { type: String, required: true, lowercase: true, trim: true, immutable: true },
    role: { type: String, enum: membershipRoles, required: true, immutable: true },
    tokenHash: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'revoked'],
      default: 'pending',
      required: true,
    },
    expiresAt: { type: Date, required: true },
    /** Whether the invitation mail left the building; 'failed' invites a resend. */
    mailStatus: { type: String, enum: ['sent', 'failed'], default: 'sent', required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

invitationSchema.index({ organizationId: 1, email: 1, status: 1 });
invitationSchema.index({ organizationId: 1, createdAt: -1 });

export type InvitationDocument = InferSchemaType<typeof invitationSchema>;
export const InvitationModel: Model<InvitationDocument> =
  (mongoose.models.Invitation as Model<InvitationDocument> | undefined) ??
  mongoose.model<InvitationDocument>('Invitation', invitationSchema);
