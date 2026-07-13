import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const outboxEventSchema = new Schema(
  {
    eventId: { type: String, required: true, unique: true, immutable: true },
    type: { type: String, required: true, immutable: true },
    schemaVersion: { type: Number, required: true, immutable: true },
    aggregateType: { type: String, required: true, immutable: true },
    aggregateId: { type: String, required: true, immutable: true },
    organizationId: { type: String, required: true, immutable: true },
    occurredAt: { type: Date, required: true, immutable: true },
    payload: { type: Schema.Types.Mixed, required: true, immutable: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'published', 'dead'],
      default: 'pending',
      required: true,
    },
    attempts: { type: Number, default: 0, required: true },
    availableAt: { type: Date, required: true },
    lockedAt: { type: Date, default: null },
    lockId: { type: String, default: null },
    publishedAt: { type: Date, default: null },
    lastError: { type: String, default: null, maxlength: 2_000 },
  },
  { timestamps: true },
);

outboxEventSchema.index({ status: 1, availableAt: 1, occurredAt: 1 });
outboxEventSchema.index({ status: 1, lockedAt: 1 });
// Retention: published events expire after 30 days. TTL only applies to
// documents whose publishedAt holds a Date, so pending/dead rows are safe.
outboxEventSchema.index({ publishedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export type OutboxEvent = InferSchemaType<typeof outboxEventSchema>;
export const OutboxEventModel: Model<OutboxEvent> =
  (mongoose.models.OutboxEvent as Model<OutboxEvent> | undefined) ??
  mongoose.model<OutboxEvent>('OutboxEvent', outboxEventSchema);
