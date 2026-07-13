import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const notificationTypes = ['mention', 'incident_assigned', 'task_assigned'] as const;

const notificationSchema = new Schema(
  {
    /** Source outbox event: with userId it makes at-least-once delivery idempotent. */
    eventId: { type: String, required: true, immutable: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      immutable: true,
    },
    type: { type: String, enum: notificationTypes, required: true, immutable: true },
    incidentId: { type: Schema.Types.ObjectId, ref: 'Incident', required: true, immutable: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    message: { type: String, required: true, immutable: true, maxlength: 500 },
    readAt: { type: Date, default: null },
    /** Email delivery state — distinct from row existence so retries can resend. */
    emailedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

notificationSchema.index({ eventId: 1, userId: 1 }, { unique: true });
notificationSchema.index({ userId: 1, organizationId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, organizationId: 1, readAt: 1 });

export type NotificationDocument = InferSchemaType<typeof notificationSchema>;
export const NotificationModel: Model<NotificationDocument> =
  (mongoose.models.Notification as Model<NotificationDocument> | undefined) ??
  mongoose.model<NotificationDocument>('Notification', notificationSchema);
