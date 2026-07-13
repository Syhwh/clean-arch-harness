import mongoose from 'mongoose';
import { EmailAlreadyInUseError } from '../../application/errors/auth.errors.js';
import type {
  AuthUserAccount,
  MembershipView,
} from '../../application/ports/identity.repository.js';
import type { SignUpUnitOfWork } from '../../application/ports/sign-up.unit-of-work.js';
import { MembershipModel } from '../../../memberships/membership.model.js';
import { OrganizationModel } from '../../../organizations/organization.model.js';
import { UserModel } from '../../../users/user.model.js';

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: number }).code === 11_000;

export class MongoSignUpUnitOfWork implements SignUpUnitOfWork {
  async commitSignUp(input: Parameters<SignUpUnitOfWork['commitSignUp']>[0]) {
    const session = await mongoose.startSession();

    try {
      let user: AuthUserAccount | null = null;
      let membership: MembershipView | null = null;

      await session.withTransaction(async () => {
        const [userDocument] = await UserModel.create(
          [
            {
              email: input.email,
              displayName: input.displayName,
              passwordHash: input.passwordHash,
            },
          ],
          { session },
        );
        const [organizationDocument] = await OrganizationModel.create(
          [{ name: input.organizationName, slug: input.organizationSlug, status: 'active' }],
          { session },
        );
        if (!userDocument || !organizationDocument) {
          throw new Error('Sign-up transaction produced no documents.');
        }

        const [membershipDocument] = await MembershipModel.create(
          [
            {
              userId: userDocument._id,
              organizationId: organizationDocument._id,
              role: 'organization_admin',
              status: 'active',
            },
          ],
          { session },
        );
        if (!membershipDocument) throw new Error('Sign-up transaction produced no membership.');

        user = {
          id: userDocument._id.toString(),
          email: userDocument.email,
          displayName: userDocument.displayName,
        };
        membership = {
          membershipId: membershipDocument._id.toString(),
          organizationId: organizationDocument._id.toString(),
          organizationName: organizationDocument.name,
          role: 'organization_admin',
        };
      });

      if (!user || !membership) throw new Error('Sign-up transaction did not complete.');
      return { user, membership };
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new EmailAlreadyInUseError();
      throw error;
    } finally {
      await session.endSession();
    }
  }
}
