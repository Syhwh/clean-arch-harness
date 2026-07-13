import type { AcceptInvitationUnitOfWork } from '../ports/accept-invitation.unit-of-work.js';
import {
  EmailAlreadyInUseError,
  InvitationEmailMismatchError,
  InvitationInvalidError,
  NewUserDetailsRequiredError,
} from '../errors/auth.errors.js';
import type {
  MembershipRepository,
  MembershipView,
  UserAccountRepository,
} from '../ports/identity.repository.js';
import type { InvitationRepository } from '../ports/invitation.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type { Clock } from '../ports/system.js';
import type { IssuedSession, SessionIssuer } from '../session/session-issuer.js';

export interface AcceptInvitationCommand {
  token: string;
  /** Present when the request is authenticated: the invite attaches to this account. */
  actor: { userId: string } | null;
  /** Present when a new account should be created for the invitee. */
  newUser: { displayName: string; password: string } | null;
}

export interface AcceptedInvitation {
  membership: MembershipView;
  /** Issued only for the new-account path; existing users keep their session. */
  session: IssuedSession | null;
}

interface AcceptInvitationDependencies {
  invitations: InvitationRepository;
  userAccounts: UserAccountRepository;
  memberships: MembershipRepository;
  unitOfWork: AcceptInvitationUnitOfWork;
  passwordHasher: PasswordHasher;
  opaqueTokens: OpaqueTokenService;
  clock: Clock;
  issueSession: SessionIssuer;
}

export const createAcceptInvitation =
  (dependencies: AcceptInvitationDependencies) =>
  async (command: AcceptInvitationCommand): Promise<AcceptedInvitation> => {
    const now = dependencies.clock.now();
    const invitation = await dependencies.invitations.findPendingByTokenHash(
      dependencies.opaqueTokens.hash(command.token),
    );
    if (!invitation || invitation.expiresAt.getTime() <= now.getTime()) {
      throw new InvitationInvalidError();
    }

    const existingUser = await dependencies.userAccounts.findByEmailWithCredentials(
      invitation.email,
    );

    if (command.actor) {
      // Authenticated path: the invitation must belong to the signed-in account.
      if (!existingUser || existingUser.id !== command.actor.userId) {
        throw new InvitationEmailMismatchError();
      }

      const { membership } = await dependencies.unitOfWork.commitAccept({
        invitationId: invitation.id,
        organizationId: invitation.organizationId,
        role: invitation.role,
        user: { kind: 'existing', userId: existingUser.id },
        acceptedAt: now,
      });
      return { membership, session: null };
    }

    // Unauthenticated path: only valid for emails without an account.
    if (existingUser) throw new EmailAlreadyInUseError();
    if (!command.newUser) throw new NewUserDetailsRequiredError();

    const passwordHash = await dependencies.passwordHasher.hash(command.newUser.password);
    const { user, membership } = await dependencies.unitOfWork.commitAccept({
      invitationId: invitation.id,
      organizationId: invitation.organizationId,
      role: invitation.role,
      user: {
        kind: 'new',
        email: invitation.email,
        displayName: command.newUser.displayName,
        passwordHash,
      },
      acceptedAt: now,
    });

    const memberships = await dependencies.memberships.listActiveForUser(user.id);
    const session = await dependencies.issueSession({
      user,
      activeMembership: membership,
      memberships: memberships.length > 0 ? memberships : [membership],
    });
    return { membership, session };
  };

export type AcceptInvitation = ReturnType<typeof createAcceptInvitation>;
