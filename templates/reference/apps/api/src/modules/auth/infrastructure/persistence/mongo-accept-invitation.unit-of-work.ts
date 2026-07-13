import mongoose, { Types } from 'mongoose';
import {
  AlreadyMemberError,
  EmailAlreadyInUseError,
  InvitationInvalidError,
} from '../../application/errors/auth.errors.js';
import type {
  AcceptInvitationUnitOfWork,
} from '../../application/ports/accept-invitation.unit-of-work.js';
import type {
  AuthUserAccount,
  MembershipView,
} from '../../application/ports/identity.repository.js';
import { MembershipModel } from '../../../memberships/membership.model.js';
import { OrganizationModel } from '../../../organizations/organization.model.js';
import { UserModel } from '../../../users/user.model.js';
import { InvitationModel } from './invitation.model.js';

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: number }).code === 11_000;

export class MongoAcceptInvitationUnitOfWork implements AcceptInvitationUnitOfWork {
  async commitAccept(input: Parameters<AcceptInvitationUnitOfWork['commitAccept']>[0]) {
    const session = await mongoose.startSession();

    try {
      let user: AuthUserAccount | null = null;
      let membership: MembershipView | null = null;

      await session.withTransaction(async () => {
        // Guarded on pending status: a concurrent accept loses this race.
        const invitation = await InvitationModel.findOneAndUpdate(
          { _id: input.invitationId, status: 'pending' },
          { $set: { status: 'accepted', acceptedAt: input.acceptedAt } },
          { session },
        ).exec();
        if (!invitation) throw new InvitationInvalidError();

        if (input.user.kind === 'new') {
          const [userDocument] = await UserModel.create(
            [
              {
                email: input.user.email,
                displayName: input.user.displayName,
                passwordHash: input.user.passwordHash,
              },
            ],
            { session },
          );
          if (!userDocument) throw new Error('Invitation accept produced no user.');
          user = {
            id: userDocument._id.toString(),
            email: userDocument.email,
            displayName: userDocument.displayName,
          };
        } else {
          const userDocument = await UserModel.findById(input.user.userId)
            .session(session)
            .exec();
          if (!userDocument) throw new InvitationInvalidError();
          user = {
            id: userDocument._id.toString(),
            email: userDocument.email,
            displayName: userDocument.displayName,
          };
        }

        const [membershipDocument] = await MembershipModel.create(
          [
            {
              userId: new Types.ObjectId(user.id),
              organizationId: new Types.ObjectId(input.organizationId),
              role: input.role,
              status: 'active',
            },
          ],
          { session },
        );
        if (!membershipDocument) throw new Error('Invitation accept produced no membership.');

        const organization = await OrganizationModel.findById(input.organizationId)
          .session(session)
          .exec();
        membership = {
          membershipId: membershipDocument._id.toString(),
          organizationId: input.organizationId,
          organizationName: organization?.name ?? 'Unknown',
          role: input.role,
        };
      });

      if (!user || !membership) throw new Error('Invitation accept did not complete.');
      return { user, membership };
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        // Either the email raced into existence or the membership already
        // exists; both surface as conflicts the caller understands.
        throw input.user.kind === 'new' && (error as { message?: string }).message?.includes('email')
          ? new EmailAlreadyInUseError()
          : new AlreadyMemberError();
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }
}
