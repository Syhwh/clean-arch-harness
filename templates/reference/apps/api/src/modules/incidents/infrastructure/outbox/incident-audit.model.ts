import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const incidentAuditSchema = new Schema(
  {
    eventId: { type: String, required: true, unique: true, immutable: true },
    eventType: { type: String, required: true, immutable: true },
    incidentId: { type: Schema.Types.ObjectId, ref: 'Incident', required: true, immutable: true },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      immutable: true,
    },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    /** Event-shaped payload; contents depend on eventType (see the audit handler). */
    details: { type: Schema.Types.Mixed, default: {}, immutable: true },
    occurredAt: { type: Date, required: true, immutable: true },
  },
  { timestamps: true },
);

incidentAuditSchema.index({ organizationId: 1, incidentId: 1, occurredAt: -1 });

export type IncidentAudit = InferSchemaType<typeof incidentAuditSchema>;
export const IncidentAuditModel: Model<IncidentAudit> =
  (mongoose.models.IncidentAudit as Model<IncidentAudit> | undefined) ??
  mongoose.model<IncidentAudit>('IncidentAudit', incidentAuditSchema);
