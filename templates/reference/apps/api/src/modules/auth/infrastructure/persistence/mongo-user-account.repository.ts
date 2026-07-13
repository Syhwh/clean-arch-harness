import { isValidObjectId } from 'mongoose';
import type {
  AuthUserAccount,
  AuthUserCredentials,
  UserAccountRepository,
} from '../../application/ports/identity.repository.js';
import { UserModel } from '../../../users/user.model.js';

export class MongoUserAccountRepository implements UserAccountRepository {
  async findByEmailWithCredentials(email: string): Promise<AuthUserCredentials | null> {
    const user = await UserModel.findOne({ email }).select('+passwordHash').lean().exec();
    if (!user) return null;

    return {
      id: user._id.toString(),
      email: user.email,
      displayName: user.displayName,
      passwordHash: user.passwordHash ?? null,
    };
  }

  async findById(userId: string): Promise<AuthUserAccount | null> {
    if (!isValidObjectId(userId)) return null;

    const user = await UserModel.findById(userId).lean().exec();
    if (!user) return null;

    return {
      id: user._id.toString(),
      email: user.email,
      displayName: user.displayName,
    };
  }

  async updatePassword(userId: string, passwordHash: string): Promise<boolean> {
    if (!isValidObjectId(userId)) return false;

    const result = await UserModel.updateOne({ _id: userId }, { $set: { passwordHash } }).exec();
    return result.matchedCount === 1;
  }
}
