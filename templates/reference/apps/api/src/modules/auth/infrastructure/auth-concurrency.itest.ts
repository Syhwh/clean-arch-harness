import { Types } from 'mongoose';
import { beforeEach, expect, it } from 'vitest';
import { MembershipModel } from '../../memberships/membership.model.js';
import { OrganizationModel } from '../../organizations/organization.model.js';
import { UserModel } from '../../users/user.model.js';
import { MongoMemberManagementUnitOfWork } from './persistence/mongo-member-management.unit-of-work.js';
import { MongoRefreshSessionRepository } from './persistence/mongo-refresh-session.repository.js';
import {
  clearCollections,
  connectIntegrationDb,
  describeIntegration,
} from '../../../test-support/mongo-itest.js';

describeIntegration('auth concurrency (Mongo)', () => {
  connectIntegrationDb();

  beforeEach(async () => {
    await clearCollections('refreshsessions', 'memberships', 'organizations', 'users');
  });

  it('refresh rotation: two parallel consumes of one session, exactly one wins', async () => {
    const repo = new MongoRefreshSessionRepository();
    const sessionId = new Types.ObjectId().toString();
    const now = new Date();

    // Seed one unrotated session directly (the repo create hashes and stores).
    await repo.create({
      familyId: 'family-1',
      tokenHash: 'hash-under-test',
      userId: new Types.ObjectId().toString(),
      organizationId: new Types.ObjectId().toString(),
      membershipId: new Types.ObjectId().toString(),
      expiresAt: new Date(now.getTime() + 60_000),
    });
    const stored = await repo.findByTokenHash('hash-under-test');
    expect(stored).not.toBeNull();

    const [first, second] = await Promise.all([
      repo.consumeForRotation(stored!.id, now),
      repo.consumeForRotation(stored!.id, now),
    ]);

    expect([first, second].filter(Boolean)).toHaveLength(1);
    void sessionId;
  });

  it('last-admin: two admins deactivating each other cannot both succeed', async () => {
    const organizationId = new Types.ObjectId();
    await OrganizationModel.create({
      _id: organizationId,
      name: 'Acme',
      slug: `acme-${organizationId.toString()}`,
      status: 'active',
    });

    const adminA = new Types.ObjectId();
    const adminB = new Types.ObjectId();
    for (const userId of [adminA, adminB]) {
      await UserModel.create({
        _id: userId,
        email: `${userId.toString()}@example.com`,
        displayName: userId.toString(),
        passwordHash: 'x',
      });
      await MembershipModel.create({
        userId,
        organizationId,
        role: 'organization_admin',
        status: 'active',
      });
    }

    const uow = new MongoMemberManagementUnitOfWork();
    const results = await Promise.allSettled([
      uow.commitMemberChange({
        organizationId: organizationId.toString(),
        targetUserId: adminA.toString(),
        change: { kind: 'status', status: 'inactive' },
      }),
      uow.commitMemberChange({
        organizationId: organizationId.toString(),
        targetUserId: adminB.toString(),
        change: { kind: 'status', status: 'inactive' },
      }),
    ]);

    // Serialization forces the invariant: at least one deactivation is
    // rejected, and an active admin remains.
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(rejected.length).toBeGreaterThanOrEqual(1);
    const activeAdmins = await MembershipModel.countDocuments({
      organizationId,
      role: 'organization_admin',
      status: 'active',
    });
    expect(activeAdmins).toBeGreaterThanOrEqual(1);
  });
});
