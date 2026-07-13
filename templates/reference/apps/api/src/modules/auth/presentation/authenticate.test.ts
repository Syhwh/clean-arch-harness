import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import { errorHandler } from '../../../shared/http/error-handler.js';
import { createCachedMembershipStatusChecker } from '../infrastructure/persistence/membership-status.checker.js';
import { JwtAccessTokenService } from '../infrastructure/security/jwt-access-token.service.js';
import { createAuthenticate } from './authenticate.js';

const accessTokens = new JwtAccessTokenService({
  secret: 'test-secret-that-is-long-enough-for-hs256',
  ttlSeconds: 900,
});

const claims = {
  userId: new Types.ObjectId().toString(),
  organizationId: new Types.ObjectId().toString(),
  membershipId: new Types.ObjectId().toString(),
  role: 'responder' as const,
};

const buildApp = (isActive: () => Promise<boolean>) => {
  const app = express();
  app.get(
    '/protected',
    createAuthenticate(accessTokens, { isMembershipActive: isActive }),
    (_request, response) => response.status(200).json({ ok: true }),
  );
  app.use(errorHandler);
  return app;
};

describe('authenticate middleware', () => {
  it('accepts a valid token with an active membership', async () => {
    const app = buildApp(vi.fn().mockResolvedValue(true));
    const { token } = accessTokens.sign(claims);

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
  });

  it('rejects a valid token whose membership went inactive', async () => {
    const app = buildApp(vi.fn().mockResolvedValue(false));
    const { token } = accessTokens.sign(claims);

    const response = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(401);
  });

  it('rejects missing and malformed tokens without consulting the checker', async () => {
    const checker = vi.fn().mockResolvedValue(true);
    const app = buildApp(checker);

    expect((await request(app).get('/protected')).status).toBe(401);
    expect(
      (await request(app).get('/protected').set('Authorization', 'Bearer garbage')).status,
    ).toBe(401);
    expect(checker).not.toHaveBeenCalled();
  });
});

describe('cached membership status checker', () => {
  it('caches within the TTL, refreshes after it, and honours invalidation', async () => {
    let currentTime = 0;
    const inner = { isMembershipActive: vi.fn().mockResolvedValue(true) };
    const cached = createCachedMembershipStatusChecker(inner, 30_000, () => currentTime);

    await cached.isMembershipActive('m-1');
    await cached.isMembershipActive('m-1');
    expect(inner.isMembershipActive).toHaveBeenCalledTimes(1);

    currentTime = 30_001;
    inner.isMembershipActive.mockResolvedValue(false);
    expect(await cached.isMembershipActive('m-1')).toBe(false);
    expect(inner.isMembershipActive).toHaveBeenCalledTimes(2);

    // Same-process deactivation: invalidate makes the next check hit the source.
    inner.isMembershipActive.mockResolvedValue(true);
    await cached.isMembershipActive('m-1');
    cached.invalidate('m-1');
    inner.isMembershipActive.mockResolvedValue(false);
    expect(await cached.isMembershipActive('m-1')).toBe(false);
  });
});
