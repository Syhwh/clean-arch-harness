import { describe, expect, it } from 'vitest';
import { createLogin } from './login.js';
import {
  FakeMemberships,
  FakePasswordHasher,
  FakeRefreshSessions,
  FakeUserAccounts,
  memberView,
  testSessionIssuer,
} from '../testing/fakes.js';

const setup = (options: { withMembership?: boolean } = {}) => {
  const userAccounts = new FakeUserAccounts([
    {
      id: 'user-1',
      email: 'admin@example.com',
      displayName: 'Alex Admin',
      passwordHash: 'hashed:correct-password',
    },
  ]);
  const memberships = new FakeMemberships(
    options.withMembership === false ? [] : [memberView()],
  );
  const refreshSessions = new FakeRefreshSessions();
  const passwordHasher = new FakePasswordHasher();

  const login = createLogin({
    userAccounts,
    memberships,
    passwordHasher,
    issueSession: testSessionIssuer(refreshSessions),
  });
  return { login, refreshSessions, passwordHasher };
};

describe('login command', () => {
  it('issues a session with the first active membership as context', async () => {
    const { login, refreshSessions } = setup();

    const session = await login({ email: 'Admin@Example.com', password: 'correct-password' });

    expect(session.user).toEqual({
      id: 'user-1',
      email: 'admin@example.com',
      displayName: 'Alex Admin',
    });
    expect(session.activeOrganization.organizationId).toBe('organization-1');
    expect(session.accessToken).toBe('access:user-1:organization-1:organization_admin');
    expect(session.refreshToken).toBe('token-1');
    expect(refreshSessions.sessions).toHaveLength(1);
    expect(refreshSessions.sessions[0]).toMatchObject({
      tokenHash: 'hash:token-1',
      userId: 'user-1',
      organizationId: 'organization-1',
    });
  });

  it('rejects a wrong password without issuing anything', async () => {
    const { login, refreshSessions } = setup();

    await expect(
      login({ email: 'admin@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(refreshSessions.sessions).toHaveLength(0);
  });

  it('answers unknown emails with the same error after burning hash time', async () => {
    const { login, passwordHasher } = setup();

    await expect(
      login({ email: 'nobody@example.com', password: 'whatever-here' }),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(passwordHasher.hashCalls).toBe(1);
  });

  it('rejects accounts without an active membership', async () => {
    const { login } = setup({ withMembership: false });

    await expect(
      login({ email: 'admin@example.com', password: 'correct-password' }),
    ).rejects.toMatchObject({ code: 'AUTH_MEMBERSHIP_REQUIRED' });
  });
});
