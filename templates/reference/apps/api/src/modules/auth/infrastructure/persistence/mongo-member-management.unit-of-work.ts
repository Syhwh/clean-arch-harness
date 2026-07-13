import mongoose, { Types } from 'mongoose';
import { LastAdminError } from '../../application/errors/auth.errors.js';
import type {
  MemberChange,
  MemberManagementUnitOfWork,
} from '../../application/ports/member-management.unit-of-work.js';
import { MembershipModel } from '../../../memberships/membership.model.js';
import { OrganizationModel } from '../../../organizations/organization.model.js';

const removesAnActiveAdmin = (
  target: { role: string; status: string },
  change: MemberChange,
): boolean => {
  const isActiveAdmin = target.role === 'organization_admin' && target.status === 'active';
  if (!isActiveAdmin) return false;
  if (change.kind === 'role') return change.role !== 'organization_admin';
  return change.status === 'inactive';
};

export class MongoMemberManagementUnitOfWork implements MemberManagementUnitOfWork {
  async commitMemberChange(
    input: Parameters<MemberManagementUnitOfWork['commitMemberChange']>[0],
  ): Promise<boolean> {
    const session = await mongoose.startSession();
    const organizationId = new Types.ObjectId(input.organizationId);
    const userId = new Types.ObjectId(input.targetUserId);

    try {
      let matched = false;
      await session.withTransaction(async () => {
        // Serialization point: every member-management transaction on this
        // organization writes the same document, so concurrent ones
        // write-conflict and withTransaction retries the loser against
        // committed state.
        await OrganizationModel.updateOne(
          { _id: organizationId },
          { $inc: { adminEpoch: 1 } },
          { session },
        ).exec();

        const target = await MembershipModel.findOne({ userId, organizationId })
          .session(session)
          .exec();
        if (!target) {
          matched = false;
          return;
        }

        if (removesAnActiveAdmin(target, input.change)) {
          const activeAdmins = await MembershipModel.countDocuments({
            organizationId,
            role: 'organization_admin',
            status: 'active',
          })
            .session(session)
            .exec();
          if (activeAdmins <= 1) throw new LastAdminError();
        }

        await MembershipModel.updateOne(
          { _id: target._id },
          {
            $set:
              input.change.kind === 'role'
                ? { role: input.change.role }
                : { status: input.change.status },
          },
          { session },
        ).exec();
        matched = true;
      });

      return matched;
    } finally {
      await session.endSession();
    }
  }
}
