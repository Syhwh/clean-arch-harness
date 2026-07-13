import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const refreshSessionSchema = new Schema(
  {
    familyId: { type: String, required: true, immutable: true },
    tokenHash: { type: String, required: true, unique: true, immutable: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      immutable: true,
    },
    membershipId: {
      type: Schema.Types.ObjectId,
      ref: 'Membership',
      required: true,
      immutable: true,
    },
    expiresAt: { type: Date, required: true, immutable: true },
    rotatedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

refreshSessionSchema.index({ familyId: 1 });
// Expired sessions are dead weight; Mongo removes them shortly after expiry.
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshSessionDocument = InferSchemaType<typeof refreshSessionSchema>;
export const RefreshSessionModel: Model<RefreshSessionDocument> =
  (mongoose.models.RefreshSession as Model<RefreshSessionDocument> | undefined) ??
  mongoose.model<RefreshSessionDocument>('RefreshSession', refreshSessionSchema);
