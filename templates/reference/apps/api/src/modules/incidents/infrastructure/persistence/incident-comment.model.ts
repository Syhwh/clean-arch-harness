import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const incidentCommentSchema = new Schema(
  {
    incidentId: { type: Schema.Types.ObjectId, ref: 'Incident', required: true, immutable: true },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      immutable: true,
    },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    body: { type: String, required: true, immutable: true, maxlength: 5_000 },
    mentions: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      immutable: true,
    },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

incidentCommentSchema.index({ organizationId: 1, incidentId: 1, createdAt: 1 });

export type IncidentCommentDocument = InferSchemaType<typeof incidentCommentSchema>;
export const IncidentCommentModel: Model<IncidentCommentDocument> =
  (mongoose.models.IncidentComment as Model<IncidentCommentDocument> | undefined) ??
  mongoose.model<IncidentCommentDocument>('IncidentComment', incidentCommentSchema);
