import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', required: true },
    /** Serialization counter for member-management transactions; never read. */
    adminEpoch: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export type Organization = InferSchemaType<typeof organizationSchema>;
export const OrganizationModel: Model<Organization> =
  (mongoose.models.Organization as Model<Organization> | undefined) ??
  mongoose.model<Organization>('Organization', organizationSchema);
