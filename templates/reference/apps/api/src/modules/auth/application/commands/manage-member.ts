import type { MembershipRole } from '@incidentflow/contracts';
import {
  MemberManagementForbiddenError,
  MemberNotFoundError,
  SelfMemberActionError,
} from '../errors/auth.errors.js';
import type { MembershipRepository } from '../ports/identity.repository.js';
import type { MemberManagementUnitOfWork } from '../ports/member-management.unit-of-work.js';
import type { RefreshSessionRepository } from '../ports/refresh-session.repository.js';
import type { Clock } from '../ports/system.js';

interface MemberActorContext {
  organizationId: string;
  actorId: string;
  actorRole: MembershipRole;
  targetUserId: string;
}

interface ManageMemberDependencies {
  memberships: MembershipRepository;
  memberManagement: MemberManagementUnitOfWork;
  refreshSessions: RefreshSessionRepository;
  clock: Clock;
  /** Busts this replica's membership-status cache so deactivation is immediate here. */
  onMembershipDeactivated?: (membershipId: string) => void;
}

/**
 * Actor guards and friendly 404s live here; the last-admin invariant lives
 * inside the unit of work, where it is serialized per organization —
 * a pre-check in this layer would be a check-then-write race.
 */
const guardActorAndLoadTarget = async (
  memberships: MembershipRepository,
  context: MemberActorContext,
) => {
  if (context.actorRole !== 'organization_admin') throw new MemberManagementForbiddenError();
  if (context.actorId === context.targetUserId) throw new SelfMemberActionError();

  const target = await memberships.findMember(context.targetUserId, context.organizationId);
  if (!target) throw new MemberNotFoundError();
  return target;
};

export interface ChangeMemberRoleCommand extends MemberActorContext {
  role: MembershipRole;
}

export const createChangeMemberRole =
  (dependencies: ManageMemberDependencies) => async (command: ChangeMemberRoleCommand) => {
    await guardActorAndLoadTarget(dependencies.memberships, command);

    const changed = await dependencies.memberManagement.commitMemberChange({
      organizationId: command.organizationId,
      targetUserId: command.targetUserId,
      change: { kind: 'role', role: command.role },
    });
    if (!changed) throw new MemberNotFoundError();
  };

export type ChangeMemberRole = ReturnType<typeof createChangeMemberRole>;

export type SetMemberStatusCommand = MemberActorContext;

export const createDeactivateMember =
  (dependencies: ManageMemberDependencies) => async (command: SetMemberStatusCommand) => {
    const target = await guardActorAndLoadTarget(dependencies.memberships, command);

    const changed = await dependencies.memberManagement.commitMemberChange({
      organizationId: command.organizationId,
      targetUserId: command.targetUserId,
      change: { kind: 'status', status: 'inactive' },
    });
    if (!changed) throw new MemberNotFoundError();

    // Refresh dies now; access tokens die at the membership-status cache
    // boundary (immediately on this replica via the invalidation hook,
    // within the cache TTL on any other replica).
    await dependencies.refreshSessions.revokeAllForUser(
      command.targetUserId,
      command.organizationId,
      dependencies.clock.now(),
    );
    dependencies.onMembershipDeactivated?.(target.membershipId);
  };

export type DeactivateMember = ReturnType<typeof createDeactivateMember>;

export const createReactivateMember =
  (dependencies: ManageMemberDependencies) => async (command: SetMemberStatusCommand) => {
    await guardActorAndLoadTarget(dependencies.memberships, command);

    const changed = await dependencies.memberManagement.commitMemberChange({
      organizationId: command.organizationId,
      targetUserId: command.targetUserId,
      change: { kind: 'status', status: 'active' },
    });
    if (!changed) throw new MemberNotFoundError();
  };

export type ReactivateMember = ReturnType<typeof createReactivateMember>;
