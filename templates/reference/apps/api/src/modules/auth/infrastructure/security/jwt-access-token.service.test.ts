import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { JwtAccessTokenService } from './jwt-access-token.service.js';

const claims = {
  userId: new Types.ObjectId().toString(),
  organizationId: new Types.ObjectId().toString(),
  membershipId: new Types.ObjectId().toString(),
  role: 'incident_manager' as const,
};

const service = new JwtAccessTokenService({
  secret: 'test-secret-that-is-long-enough-for-hs256',
  ttlSeconds: 900,
});

describe('jwt access token service', () => {
  it('round-trips claims through sign and verify', () => {
    const { token, expiresInSeconds } = service.sign(claims);

    expect(expiresInSeconds).toBe(900);
    expect(service.verify(token)).toEqual(claims);
  });

  it('rejects tokens signed with a different secret', () => {
    const other = new JwtAccessTokenService({
      secret: 'another-secret-that-is-also-long-enough',
      ttlSeconds: 900,
    });

    expect(service.verify(other.sign(claims).token)).toBeNull();
  });

  it('rejects tampered and malformed tokens', () => {
    const { token } = service.sign(claims);
    const tampered = `${token.slice(0, -2)}xx`;

    expect(service.verify(tampered)).toBeNull();
    expect(service.verify('not-a-jwt')).toBeNull();
    expect(service.verify('')).toBeNull();
  });

  it('rejects expired tokens', async () => {
    const shortLived = new JwtAccessTokenService({
      secret: 'test-secret-that-is-long-enough-for-hs256',
      ttlSeconds: 1,
    });
    const { token } = shortLived.sign(claims);

    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(shortLived.verify(token)).toBeNull();
  });
});
