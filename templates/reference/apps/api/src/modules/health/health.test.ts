import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

const testApp = () => createApp({ incidentRouter: Router() });

describe('health routes', () => {
  it('reports that the process is alive', async () => {
    const response = await request(testApp()).get('/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns a structured response for unknown routes', async () => {
    const response = await request(testApp()).get('/missing');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
