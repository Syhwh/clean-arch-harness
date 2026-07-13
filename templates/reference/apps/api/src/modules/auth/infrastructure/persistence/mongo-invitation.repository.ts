import { isValidObjectId, Types } from 'mongoose';
import type {
  InvitationRecord,
  InvitationRepository,
} from '../../application/ports/invitation.repository.js';
import { OrganizationModel } from '../../../organizations/organization.model.js';
import { InvitationModel, type InvitationDocument } from './invitation.model.js';

type PersistedInvitation = InvitationDocument & { _id: Types.ObjectId; createdAt: Date };

const toRecord = (document: PersistedInvitation): InvitationRecord => ({
  id: document._id.toString(),
  organizationId: document.organizationId.toString(),
  email: document.email,
  role: document.role,
  status: document.status,
  tokenHash: document.tokenHash,
  expiresAt: document.expiresAt,
  invitedBy: document.invitedBy.toString(),
  createdAt: document.createdAt,
  mailStatus: document.mailStatus ?? 'sent',
});

export class MongoInvitationRepository implements InvitationRepository {
  async create(input: Parameters<InvitationRepository['create']>[0]) {
    const document = await InvitationModel.create({
      organizationId: new Types.ObjectId(input.organizationId),
      email: input.email,
      role: input.role,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      invitedBy: new Types.ObjectId(input.invitedBy),
    });
    return toRecord(document.toObject());
  }

  async findPendingByTokenHash(tokenHash: string) {
    const document = await InvitationModel.findOne({ tokenHash, status: 'pending' })
      .lean()
      .exec();
    if (!document) return null;

    const organization = await OrganizationModel.findById(document.organizationId)
      .lean()
      .exec();
    return {
      ...toRecord(document),
      organizationName: organization?.name ?? 'your organization',
    };
  }

  async hasPending(organizationId: string, email: string): Promise<boolean> {
    const count = await InvitationModel.countDocuments({
      organizationId: new Types.ObjectId(organizationId),
      email,
      status: 'pending',
    }).exec();
    return count > 0;
  }

  async revoke(invitationId: string, organizationId: string, revokedAt: Date): Promise<boolean> {
    if (!isValidObjectId(invitationId)) return false;

    const result = await InvitationModel.updateOne(
      {
        _id: invitationId,
        organizationId: new Types.ObjectId(organizationId),
        status: 'pending',
      },
      { $set: { status: 'revoked', revokedAt } },
    ).exec();
    return result.modifiedCount === 1;
  }

  async setMailStatus(invitationId: string, mailStatus: 'sent' | 'failed'): Promise<void> {
    await InvitationModel.updateOne({ _id: invitationId }, { $set: { mailStatus } }).exec();
  }

  async rotateToken(
    invitationId: string,
    organizationId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<InvitationRecord | null> {
    if (!isValidObjectId(invitationId)) return null;

    const document = await InvitationModel.findOneAndUpdate(
      {
        _id: invitationId,
        organizationId: new Types.ObjectId(organizationId),
        status: 'pending',
      },
      { $set: { tokenHash, expiresAt } },
      { new: true },
    )
      .lean()
      .exec();
    return document ? toRecord(document) : null;
  }

  async listForOrganization(organizationId: string): Promise<InvitationRecord[]> {
    const documents = await InvitationModel.find({
      organizationId: new Types.ObjectId(organizationId),
    })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return documents.map(toRecord);
  }
}
