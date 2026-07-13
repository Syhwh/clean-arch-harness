import { Types } from 'mongoose';
import type {
  RefreshSession,
  RefreshSessionRepository,
} from '../../application/ports/refresh-session.repository.js';
import { RefreshSessionModel } from './refresh-session.model.js';

export class MongoRefreshSessionRepository implements RefreshSessionRepository {
  async create(session: Omit<RefreshSession, 'id' | 'rotatedAt' | 'revokedAt'>): Promise<void> {
    await RefreshSessionModel.create({
      familyId: session.familyId,
      tokenHash: session.tokenHash,
      userId: new Types.ObjectId(session.userId),
      organizationId: new Types.ObjectId(session.organizationId),
      membershipId: new Types.ObjectId(session.membershipId),
      expiresAt: session.expiresAt,
    });
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshSession | null> {
    const document = await RefreshSessionModel.findOne({ tokenHash }).lean().exec();
    if (!document) return null;

    return {
      id: document._id.toString(),
      familyId: document.familyId,
      tokenHash: document.tokenHash,
      userId: document.userId.toString(),
      organizationId: document.organizationId.toString(),
      membershipId: document.membershipId.toString(),
      expiresAt: document.expiresAt,
      rotatedAt: document.rotatedAt ?? null,
      revokedAt: document.revokedAt ?? null,
    };
  }

  async consumeForRotation(sessionId: string, rotatedAt: Date): Promise<boolean> {
    const result = await RefreshSessionModel.updateOne(
      { _id: sessionId, rotatedAt: null, revokedAt: null },
      { $set: { rotatedAt } },
    ).exec();
    return result.modifiedCount === 1;
  }

  async revokeFamily(familyId: string, revokedAt: Date): Promise<void> {
    await RefreshSessionModel.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt } },
    ).exec();
  }

  async revokeAllForUser(
    userId: string,
    organizationId: string,
    revokedAt: Date,
  ): Promise<void> {
    await RefreshSessionModel.updateMany(
      {
        userId: new Types.ObjectId(userId),
        organizationId: new Types.ObjectId(organizationId),
        revokedAt: null,
      },
      { $set: { revokedAt } },
    ).exec();
  }

  async revokeEverywhereForUser(userId: string, revokedAt: Date): Promise<void> {
    await RefreshSessionModel.updateMany(
      { userId: new Types.ObjectId(userId), revokedAt: null },
      { $set: { revokedAt } },
    ).exec();
  }
}
