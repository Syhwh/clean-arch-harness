import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const passwordResetTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    tokenHash: { type: String, required: true, unique: true, immutable: true },
    expiresAt: { type: Date, required: true, immutable: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Expired tokens are useless; Mongo removes them shortly after expiry.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type PasswordResetTokenDocument = InferSchemaType<typeof passwordResetTokenSchema>;
export const PasswordResetTokenModel: Model<PasswordResetTokenDocument> =
  (mongoose.models.PasswordResetToken as Model<PasswordResetTokenDocument> | undefined) ??
  mongoose.model<PasswordResetTokenDocument>('PasswordResetToken', passwordResetTokenSchema);
