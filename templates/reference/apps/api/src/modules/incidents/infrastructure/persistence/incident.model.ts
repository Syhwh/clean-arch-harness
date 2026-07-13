import { incidentSeverities, incidentStatuses } from '@incidentflow/contracts';
import mongoose, { Schema, model, type InferSchemaType, type Model } from 'mongoose';

const incidentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 10_000 },
    severity: { type: String, enum: incidentSeverities, required: true },
    status: { type: String, enum: incidentStatuses, default: 'open', required: true },
    affectedService: { type: String, required: true, trim: true, maxlength: 120 },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    archivedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  },
);

incidentSchema.index({ organizationId: 1, status: 1, updatedAt: -1 });
incidentSchema.index({ organizationId: 1, severity: 1, createdAt: -1 });
incidentSchema.index({ organizationId: 1, assigneeId: 1, status: 1 });

export type Incident = InferSchemaType<typeof incidentSchema>;
export const IncidentModel: Model<Incident> =
  (mongoose.models.Incident as Model<Incident> | undefined) ??
  model<Incident>('Incident', incidentSchema);
