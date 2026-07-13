import { taskStatuses } from '@incidentflow/contracts';
import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const taskSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      immutable: true,
    },
    incidentId: { type: Schema.Types.ObjectId, ref: 'Incident', required: true, immutable: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: null, trim: true, maxlength: 2_000 },
    status: { type: String, enum: taskStatuses, default: 'todo', required: true },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  },
  { timestamps: true, optimisticConcurrency: true },
);

taskSchema.index({ organizationId: 1, incidentId: 1, createdAt: 1 });
taskSchema.index({ organizationId: 1, assigneeId: 1, status: 1 });

export type TaskDocument = InferSchemaType<typeof taskSchema>;
export const TaskModel: Model<TaskDocument> =
  (mongoose.models.Task as Model<TaskDocument> | undefined) ??
  mongoose.model<TaskDocument>('Task', taskSchema);
