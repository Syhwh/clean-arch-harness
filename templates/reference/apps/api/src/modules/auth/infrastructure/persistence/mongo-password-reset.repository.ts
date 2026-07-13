import mongoose, { Types } from 'mongoose';
import type {
  PasswordResetRepository,
  PasswordResetToken,
  PasswordResetUnitOfWork,
} from '../../application/ports/password-reset.repository.js';
import { RefreshSessionModel } from './refresh-session.model.js';
import { PasswordResetTokenModel } from './password-reset-token.model.js';
import { UserModel } from '../../../users/user.model.js';

export class MongoPasswordResetRepository implements PasswordResetRepository {
  async create(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    await PasswordResetTokenModel.create({
      userId: new Types.ObjectId(input.userId),
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    });
  }

  async findByTokenHash(tokenHash: string): Promise<PasswordResetToken | null> {
    const document = await PasswordResetTokenModel.findOne({ tokenHash }).lean().exec();
    if (!document) return null;

    return {
      id: document._id.toString(),
      userId: document.userId.toString(),
      tokenHash: document.tokenHash,
      expiresAt: document.expiresAt,
      usedAt: document.usedAt ?? null,
    };
  }

}

export class MongoPasswordResetUnitOfWork implements PasswordResetUnitOfWork {
  async commitReset(
    input: Parameters<PasswordResetUnitOfWork['commitReset']>[0],
  ): Promise<boolean> {
    const session = await mongoose.startSession();

    try {
      let committed = false;
      await session.withTransaction(async () => {
        // Guarded consumption: a raced duplicate submit aborts here and the
        // whole transaction rolls back.
        const consumed = await PasswordResetTokenModel.updateOne(
          { _id: input.tokenId, usedAt: null },
          { $set: { usedAt: input.now } },
          { session },
        ).exec();
        if (consumed.modifiedCount !== 1) {
          committed = false;
          return;
        }

        const updated = await UserModel.updateOne(
          { _id: new Types.ObjectId(input.userId) },
          { $set: { passwordHash: input.passwordHash } },
          { session },
        ).exec();
        if (updated.matchedCount !== 1) {
          throw new Error('Password reset target user no longer exists.');
        }

        await RefreshSessionModel.updateMany(
          { userId: new Types.ObjectId(input.userId), revokedAt: null },
          { $set: { revokedAt: input.now } },
          { session },
        ).exec();
        committed = true;
      });

      return committed;
    } finally {
      await session.endSession();
    }
  }
}
