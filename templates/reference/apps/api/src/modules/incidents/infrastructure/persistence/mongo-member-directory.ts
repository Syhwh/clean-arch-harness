import { isValidObjectId, Types } from 'mongoose';
import type { MemberDirectory } from '../../application/ports/member-directory.js';
import { MembershipModel } from '../../../memberships/membership.model.js';

export class MongoMemberDirectory implements MemberDirectory {
  async isActiveMember(userId: string, organizationId: string): Promise<boolean> {
    if (!isValidObjectId(userId) || !isValidObjectId(organizationId)) return false;

    const count = await MembershipModel.countDocuments({
      userId: new Types.ObjectId(userId),
      organizationId: new Types.ObjectId(organizationId),
      status: 'active',
    }).exec();
    return count > 0;
  }

  async filterActiveMembers(userIds: string[], organizationId: string): Promise<string[]> {
    const validIds = userIds.filter((userId) => isValidObjectId(userId));
    if (validIds.length === 0 || !isValidObjectId(organizationId)) return [];

    const memberships = await MembershipModel.find({
      userId: { $in: validIds.map((userId) => new Types.ObjectId(userId)) },
      organizationId: new Types.ObjectId(organizationId),
      status: 'active',
    })
      .select('userId')
      .lean()
      .exec();
    return memberships.map((membership) => membership.userId.toString());
  }
}
