import { LastAdminError } from '../errors/auth.errors.js';
import type { AccessTokenService } from '../ports/access-token.service.js';
import type {
  AuthUserCredentials,
  MembershipRepository,
  MembershipView,
  UserAccountRepository,
} from '../ports/identity.repository.js';
import type {
  InvitationRecord,
  InvitationRepository,
} from '../ports/invitation.repository.js';
import type { OpaqueTokenService } from '../ports/opaque-token.service.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type {
  RefreshSession,
  RefreshSessionRepository,
} from '../ports/refresh-session.repository.js';
import { createSessionIssuer, type SessionIssuer } from '../session/session-issuer.js';

export const fixedClock = (iso = '2026-01-01T00:00:00Z') => ({ now: () => new Date(iso) });

export const sequentialIds = (prefix = 'id') => {
  let counter = 0;
  return {
    next: () => {
      counter += 1;
      return `${prefix}-${counter}`;
    },
  };
};

export class FakePasswordHasher implements PasswordHasher {
  hashCalls = 0;

  async hash(plainText: string): Promise<string> {
    this.hashCalls += 1;
    return `hashed:${plainText}`;
  }

  async verify(hash: string, plainText: string): Promise<boolean> {
    return hash === `hashed:${plainText}`;
  }
}

export class FakeOpaqueTokens implements OpaqueTokenService {
  #counter = 0;

  generate(): { token: string; hash: string } {
    this.#counter += 1;
    const token = `token-${this.#counter}`;
    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return `hash:${token}`;
  }
}

export class FakeAccessTokens implements AccessTokenService {
  sign(claims: Parameters<AccessTokenService['sign']>[0]) {
    return {
      token: `access:${claims.userId}:${claims.organizationId}:${claims.role}`,
      expiresInSeconds: 900,
    };
  }

  verify(token: string) {
    const [kind, userId, organizationId, role] = token.split(':');
    if (kind !== 'access' || !userId || !organizationId || !role) return null;
    return {
      userId,
      organizationId,
      membershipId: 'membership-1',
      role: role as never,
    };
  }
}

export class FakeUserAccounts implements UserAccountRepository {
  constructor(public users: AuthUserCredentials[] = []) {}

  async findByEmailWithCredentials(email: string) {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(userId: string) {
    const user = this.users.find((candidate) => candidate.id === userId);
    return user ? { id: user.id, email: user.email, displayName: user.displayName } : null;
  }

  async updatePassword(userId: string, passwordHash: string) {
    const user = this.users.find((candidate) => candidate.id === userId);
    if (!user) return false;
    user.passwordHash = passwordHash;
    return true;
  }
}

export type FakeMembershipRecord = MembershipView & {
  userId: string;
  status?: 'active' | 'inactive';
};

export class FakeMemberships implements MembershipRepository {
  constructor(public views: FakeMembershipRecord[] = []) {}

  async listActiveForUser(userId: string) {
    return this.views
      .filter((view) => view.userId === userId && (view.status ?? 'active') === 'active')
      .map((view) => ({
        membershipId: view.membershipId,
        organizationId: view.organizationId,
        organizationName: view.organizationName,
        role: view.role,
      }));
  }

  async findActiveForOrganization(userId: string, organizationId: string) {
    const memberships = await this.listActiveForUser(userId);
    return memberships.find((view) => view.organizationId === organizationId) ?? null;
  }

  async listMembersOfOrganization(organizationId: string) {
    return this.views
      .filter((view) => view.organizationId === organizationId)
      .map((view) => ({
        userId: view.userId,
        displayName: `Member ${view.userId}`,
        email: `${view.userId}@example.com`,
        role: view.role,
        status: view.status ?? ('active' as const),
      }));
  }

  #find(userId: string, organizationId: string) {
    return (
      this.views.find(
        (view) => view.userId === userId && view.organizationId === organizationId,
      ) ?? null
    );
  }

  async findMember(userId: string, organizationId: string) {
    const view = this.#find(userId, organizationId);
    return view
      ? {
          membershipId: view.membershipId,
          role: view.role,
          status: view.status ?? ('active' as const),
        }
      : null;
  }

}

/** Applies member changes against a FakeMemberships store with the last-admin guard. */
export class FakeMemberManagement {
  constructor(private readonly memberships: FakeMemberships) {}

  async commitMemberChange(input: {
    organizationId: string;
    targetUserId: string;
    change:
      | { kind: 'role'; role: MembershipView['role'] }
      | { kind: 'status'; status: 'active' | 'inactive' };
  }): Promise<boolean> {
    const view = this.memberships.views.find(
      (candidate) =>
        candidate.userId === input.targetUserId &&
        candidate.organizationId === input.organizationId,
    );
    if (!view) return false;

    const isActiveAdmin =
      view.role === 'organization_admin' && (view.status ?? 'active') === 'active';
    const removesAdmin =
      isActiveAdmin &&
      (input.change.kind === 'role'
        ? input.change.role !== 'organization_admin'
        : input.change.status === 'inactive');
    if (removesAdmin) {
      const activeAdmins = this.memberships.views.filter(
        (candidate) =>
          candidate.organizationId === input.organizationId &&
          candidate.role === 'organization_admin' &&
          (candidate.status ?? 'active') === 'active',
      ).length;
      if (activeAdmins <= 1) throw new LastAdminError();
    }

    if (input.change.kind === 'role') view.role = input.change.role;
    else view.status = input.change.status;
    return true;
  }
}

export class FakeRefreshSessions implements RefreshSessionRepository {
  sessions: RefreshSession[] = [];
  #counter = 0;

  async create(session: Omit<RefreshSession, 'id' | 'rotatedAt' | 'revokedAt'>) {
    this.#counter += 1;
    this.sessions.push({
      ...session,
      id: `session-${this.#counter}`,
      rotatedAt: null,
      revokedAt: null,
    });
  }

  async findByTokenHash(tokenHash: string) {
    return this.sessions.find((session) => session.tokenHash === tokenHash) ?? null;
  }

  async consumeForRotation(sessionId: string, rotatedAt: Date) {
    const session = this.sessions.find(
      (candidate) =>
        candidate.id === sessionId && candidate.rotatedAt === null && candidate.revokedAt === null,
    );
    if (!session) return false;
    session.rotatedAt = rotatedAt;
    return true;
  }

  async revokeFamily(familyId: string, revokedAt: Date) {
    for (const session of this.sessions) {
      if (session.familyId === familyId && !session.revokedAt) session.revokedAt = revokedAt;
    }
  }

  async revokeAllForUser(userId: string, organizationId: string, revokedAt: Date) {
    for (const session of this.sessions) {
      if (
        session.userId === userId &&
        session.organizationId === organizationId &&
        !session.revokedAt
      ) {
        session.revokedAt = revokedAt;
      }
    }
  }

  async revokeEverywhereForUser(userId: string, revokedAt: Date) {
    for (const session of this.sessions) {
      if (session.userId === userId && !session.revokedAt) session.revokedAt = revokedAt;
    }
  }
}

export class FakeInvitations implements InvitationRepository {
  records: Array<
    InvitationRecord & { organizationName: string; mailStatus: 'sent' | 'failed' }
  > = [];
  #counter = 0;

  async create(input: Parameters<InvitationRepository['create']>[0]) {
    this.#counter += 1;
    const record = {
      ...input,
      id: `invitation-${this.#counter}`,
      status: 'pending' as const,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      mailStatus: 'sent' as const,
      organizationName: 'Acme Reliability',
    };
    this.records.push(record);
    return record;
  }

  async setMailStatus(invitationId: string, mailStatus: 'sent' | 'failed') {
    const record = this.records.find((candidate) => candidate.id === invitationId);
    if (record) record.mailStatus = mailStatus;
  }

  async rotateToken(
    invitationId: string,
    organizationId: string,
    tokenHash: string,
    expiresAt: Date,
  ) {
    const record = this.records.find(
      (candidate) =>
        candidate.id === invitationId &&
        candidate.organizationId === organizationId &&
        candidate.status === 'pending',
    );
    if (!record) return null;
    record.tokenHash = tokenHash;
    record.expiresAt = expiresAt;
    return record;
  }

  async findPendingByTokenHash(tokenHash: string) {
    return (
      this.records.find(
        (record) => record.tokenHash === tokenHash && record.status === 'pending',
      ) ?? null
    );
  }

  async hasPending(organizationId: string, email: string) {
    return this.records.some(
      (record) =>
        record.organizationId === organizationId &&
        record.email === email &&
        record.status === 'pending',
    );
  }

  async revoke(invitationId: string, organizationId: string) {
    const record = this.records.find(
      (candidate) =>
        candidate.id === invitationId &&
        candidate.organizationId === organizationId &&
        candidate.status === 'pending',
    );
    if (!record) return false;
    record.status = 'revoked';
    return true;
  }

  async listForOrganization(organizationId: string) {
    return this.records.filter((record) => record.organizationId === organizationId);
  }
}

export class FakePasswordResets {
  tokens: Array<{
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    usedAt: Date | null;
  }> = [];
  #counter = 0;

  async create(input: { userId: string; tokenHash: string; expiresAt: Date }) {
    this.#counter += 1;
    this.tokens.push({ ...input, id: `reset-${this.#counter}`, usedAt: null });
  }

  async findByTokenHash(tokenHash: string) {
    return this.tokens.find((token) => token.tokenHash === tokenHash) ?? null;
  }
}

/**
 * Pseudo-transactional reset commit over the in-memory fakes: consume the
 * token, update the password, revoke sessions — rolling the token back when
 * a later step fails, mirroring the Mongo transaction's atomicity.
 */
export class FakePasswordResetUnitOfWork {
  constructor(
    private readonly tokens: FakePasswordResets,
    private readonly users: FakeUserAccounts,
    private readonly sessions: FakeRefreshSessions,
  ) {}

  async commitReset(input: {
    tokenId: string;
    userId: string;
    passwordHash: string;
    now: Date;
  }): Promise<boolean> {
    const token = this.tokens.tokens.find(
      (candidate) => candidate.id === input.tokenId && candidate.usedAt === null,
    );
    if (!token) return false;
    token.usedAt = input.now;

    const updated = await this.users.updatePassword(input.userId, input.passwordHash);
    if (!updated) {
      token.usedAt = null;
      throw new Error('Password reset target user no longer exists.');
    }

    await this.sessions.revokeEverywhereForUser(input.userId, input.now);
    return true;
  }
}

export const testSessionIssuer = (
  refreshSessions: FakeRefreshSessions,
  clock = fixedClock(),
): SessionIssuer =>
  createSessionIssuer({
    refreshSessions,
    accessTokens: new FakeAccessTokens(),
    opaqueTokens: new FakeOpaqueTokens(),
    clock,
    ids: sequentialIds('family'),
    refreshTokenTtlMs: 30 * 24 * 60 * 60 * 1_000,
  });

export const memberView = (
  overrides: Partial<MembershipView & { userId: string }> = {},
): MembershipView & { userId: string } => ({
  userId: 'user-1',
  membershipId: 'membership-1',
  organizationId: 'organization-1',
  organizationName: 'Acme Reliability',
  role: 'organization_admin',
  ...overrides,
});
