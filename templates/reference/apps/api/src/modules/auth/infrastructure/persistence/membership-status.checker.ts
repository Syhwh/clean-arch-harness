import { isValidObjectId } from 'mongoose';
import type { MembershipStatusChecker } from '../../application/ports/membership-status.js';
import { MembershipModel } from '../../../memberships/membership.model.js';

export class MongoMembershipStatusChecker implements MembershipStatusChecker {
  async isMembershipActive(membershipId: string): Promise<boolean> {
    if (!isValidObjectId(membershipId)) return false;

    const membership = await MembershipModel.findById(membershipId)
      .select('status')
      .lean()
      .exec();
    return membership?.status === 'active';
  }
}

export interface CachedMembershipStatusChecker extends MembershipStatusChecker {
  /** Drops one entry so a same-process deactivation takes effect immediately. */
  invalidate(membershipId: string): void;
}

/**
 * TTL cache in front of the status lookup: one indexed query per membership
 * per `ttlMs` instead of one per request. Offboarding latency is therefore
 * bounded by `ttlMs` per API replica (immediate on the replica that
 * performed the deactivation, which invalidates its own entry).
 */
export const createCachedMembershipStatusChecker = (
  inner: MembershipStatusChecker,
  ttlMs: number,
  now: () => number = () => Date.now(),
): CachedMembershipStatusChecker => {
  const entries = new Map<string, { value: boolean; expiresAt: number }>();

  return {
    async isMembershipActive(membershipId: string): Promise<boolean> {
      const cached = entries.get(membershipId);
      if (cached && cached.expiresAt > now()) return cached.value;

      const value = await inner.isMembershipActive(membershipId);
      entries.set(membershipId, { value, expiresAt: now() + ttlMs });

      // Opportunistic pruning keeps the map bounded without a timer.
      if (entries.size > 10_000) {
        for (const [key, entry] of entries) {
          if (entry.expiresAt <= now()) entries.delete(key);
        }
      }
      return value;
    },
    invalidate(membershipId: string): void {
      entries.delete(membershipId);
    },
  };
};
