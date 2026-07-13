import { isValidObjectId, Types } from 'mongoose';
import type {
  MembershipRepository,
  MembershipView,
  OrganizationMemberView,
} from '../../application/ports/identity.repository.js';
import { MembershipModel } from '../../../memberships/membership.model.js';
import { OrganizationModel } from '../../../organizations/organization.model.js';
import { UserModel } from '../../../users/user.model.js';

export class MongoMembershipRepository implements MembershipRepository {
  async listActiveForUser(userId: string): Promise<MembershipView[]> {
    if (!isValidObjectId(userId)) return [];

    const memberships = await MembershipModel.find({
      userId: new Types.ObjectId(userId),
      status: 'active',
    })
      .lean()
      .exec();
    if (memberships.length === 0) return [];

    const organizations = await OrganizationModel.find({
      _id: { $in: memberships.map((membership) => membership.organizationId) },
    })
      .lean()
      .exec();
    const namesById = new Map(
      organizations.map((organization) => [organization._id.toString(), organization.name]),
    );

    return memberships.map((membership) => ({
      membershipId: membership._id.toString(),
      organizationId: membership.organizationId.toString(),
      organizationName: namesById.get(membership.organizationId.toString()) ?? 'Unknown',
      role: membership.role,
    }));
  }

  async findActiveForOrganization(
    userId: string,
    organizationId: string,
  ): Promise<MembershipView | null> {
    if (!isValidObjectId(userId) || !isValidObjectId(organizationId)) return null;

    const memberships = await this.listActiveForUser(userId);
    return (
      memberships.find((membership) => membership.organizationId === organizationId) ?? null
    );
  }

  async listMembersOfOrganization(organizationId: string): Promise<OrganizationMemberView[]> {
    if (!isValidObjectId(organizationId)) return [];

    const memberships = await MembershipModel.find({
      organizationId: new Types.ObjectId(organizationId),
    })
      .lean()
      .exec();
    if (memberships.length === 0) return [];

    const users = await UserModel.find({
      _id: { $in: memberships.map((membership) => membership.userId) },
    })
      .lean()
      .exec();
    const usersById = new Map(users.map((user) => [user._id.toString(), user]));

    return memberships.flatMap((membership) => {
      const user = usersById.get(membership.userId.toString());
      if (!user) return [];
      return [
        {
          userId: membership.userId.toString(),
          displayName: user.displayName,
          email: user.email,
          role: membership.role,
          status: membership.status,
        },
      ];
    });
  }

  async findMember(userId: string, organizationId: string) {
    if (!isValidObjectId(userId) || !isValidObjectId(organizationId)) return null;

    const membership = await MembershipModel.findOne({
      userId: new Types.ObjectId(userId),
      organizationId: new Types.ObjectId(organizationId),
    })
      .lean()
      .exec();
    return membership
      ? {
          membershipId: membership._id.toString(),
          role: membership.role,
          status: membership.status,
        }
      : null;
  }

}
