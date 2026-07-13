import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createMetricsHandler } from './metrics.js';
import { errorHandler } from '../http/error-handler.js';

const app = (token?: string) => {
  const instance = express();
  instance.get('/metrics', createMetricsHandler(token));
  instance.use(errorHandler);
  return instance;
};

describe('metrics endpoint', () => {
  it('serves Prometheus text when no token is configured', async () => {
    const response = await request(app()).get('/metrics');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('process_cpu');
  });

  it('requires a matching bearer token when configured', async () => {
    const guarded = app('secret-token');

    expect((await request(guarded).get('/metrics')).status).toBe(401);
    expect(
      (await request(guarded).get('/metrics').set('Authorization', 'Bearer wrong')).status,
    ).toBe(401);

    const ok = await request(guarded).get('/metrics').set('Authorization', 'Bearer secret-token');
    expect(ok.status).toBe(200);
  });
});
