import { membershipRoles } from '@incidentflow/contracts';
import mongoose, {
  Schema,
  type InferSchemaType,
  type Model,
} from 'mongoose';

export { membershipRoles };

const membershipSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: membershipRoles, required: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', required: true },
  },
  { timestamps: true },
);

membershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, status: 1 });

export type Membership = InferSchemaType<typeof membershipSchema>;
export const MembershipModel: Model<Membership> =
  (mongoose.models.Membership as Model<Membership> | undefined) ??
  mongoose.model<Membership>('Membership', membershipSchema);