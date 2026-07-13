import argon2 from 'argon2';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from './connect.js';
import { IncidentModel } from '../../modules/incidents/infrastructure/persistence/incident.model.js';
import { MembershipModel } from '../../modules/memberships/membership.model.js';
import { OrganizationModel } from '../../modules/organizations/organization.model.js';
import { UserModel } from '../../modules/users/user.model.js';
import { logger } from '../../shared/logger/logger.js';

const ids = {
  admin: new Types.ObjectId('64b000000000000000000001'),
  responder: new Types.ObjectId('64b000000000000000000002'),
  viewer: new Types.ObjectId('64b000000000000000000003'),
  organization: new Types.ObjectId('64b000000000000000000010'),
  adminMembership: new Types.ObjectId('64b000000000000000000020'),
  responderMembership: new Types.ObjectId('64b000000000000000000021'),
  viewerMembership: new Types.ObjectId('64b000000000000000000022'),
  incidentOne: new Types.ObjectId('64b000000000000000000101'),
  incidentTwo: new Types.ObjectId('64b000000000000000000102'),
};

/** Development-only credentials, one account per role worth exercising. */
export const seedAccounts = [
  { id: ids.admin, email: 'admin@example.com', displayName: 'Alex Admin', role: 'organization_admin', membershipId: ids.adminMembership },
  { id: ids.responder, email: 'responder@example.com', displayName: 'Riley Responder', role: 'responder', membershipId: ids.responderMembership },
  { id: ids.viewer, email: 'viewer@example.com', displayName: 'Val Viewer', role: 'viewer', membershipId: ids.viewerMembership },
] as const;

export const SEED_PASSWORD = 'Password123!';

async function seed(): Promise<void> {
  await connectDatabase();

  const passwordHash = await argon2.hash(SEED_PASSWORD, { type: argon2.argon2id });

  await OrganizationModel.updateOne(
    { _id: ids.organization },
    {
      $set: {
        name: 'Acme Reliability',
        slug: 'acme-reliability',
        status: 'active',
      },
    },
    { upsert: true },
  );

  for (const account of seedAccounts) {
    await UserModel.updateOne(
      { _id: account.id },
      {
        $set: {
          email: account.email,
          displayName: account.displayName,
          passwordHash,
        },
      },
      { upsert: true },
    );

    await MembershipModel.updateOne(
      { _id: account.membershipId },
      {
        $set: {
          userId: account.id,
          organizationId: ids.organization,
          role: account.role,
          status: 'active',
        },
      },
      { upsert: true },
    );
  }

  await IncidentModel.updateOne(
    { _id: ids.incidentOne },
    {
      $set: {
        organizationId: ids.organization,
        title: 'Checkout API latency',
        description: 'P95 response time is above the service objective.',
        severity: 'high',
        status: 'investigating',
        affectedService: 'checkout-api',
        assigneeId: ids.responder,
        createdBy: ids.admin,
        archivedAt: null,
      },
    },
    { upsert: true },
  );

  await IncidentModel.updateOne(
    { _id: ids.incidentTwo },
    {
      $set: {
        organizationId: ids.organization,
        title: 'Delayed notification delivery',
        description: 'Notification jobs are accumulating in the worker queue.',
        severity: 'medium',
        status: 'open',
        affectedService: 'notification-worker',
        assigneeId: null,
        createdBy: ids.admin,
        archivedAt: null,
      },
    },
    { upsert: true },
  );

  logger.info(
    {
      organizationId: ids.organization.toString(),
      accounts: seedAccounts.map((account) => `${account.email} (${account.role})`),
      password: SEED_PASSWORD,
    },
    'Development seed completed',
  );
}

seed()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'Development seed failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
