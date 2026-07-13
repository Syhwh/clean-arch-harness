import express, { type RequestHandler } from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  incidentDetailSchema,
  incidentSummarySchema,
  paginatedResponseSchema,
} from '@incidentflow/contracts';
import { AppError } from '../../../shared/errors/app-error.js';
import { errorHandler } from '../../../shared/http/error-handler.js';
import {
  IncidentActionForbiddenError,
  IncidentConcurrencyError,
  IncidentNotFoundError,
  IncidentStatusChangeNotSupportedError,
} from '../application/errors/incident.errors.js';
import { InvalidIncidentTransitionError } from '../domain/incident.lifecycle.js';
import type { Incident } from '../domain/incident.entity.js';
import {
  createChangeIncidentStatusController,
  createListIncidentsController,
  createReportIncidentController,
  createResolveIncidentController,
} from './incident.controller.js';
import { createIncidentRouter } from './incident.routes.js';

const organizationId = new Types.ObjectId();
const userId = new Types.ObjectId();

const sampleIncident: Incident = {
  id: new Types.ObjectId().toString(),
  version: 0,
  organizationId: organizationId.toString(),
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'open',
  affectedService: 'api',
  assigneeId: null,
  createdBy: userId.toString(),
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  archivedAt: null,
};

/** Header-driven fake identity: tests choose whether a request is authenticated. */
const testAuthenticate: RequestHandler = (request, _response, next) => {
  if (!request.header('x-test-authenticated')) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
    return;
  }
  request.auth = {
    userId,
    organizationId,
    membershipId: new Types.ObjectId(),
    role: (request.header('x-test-role') ?? 'incident_manager') as NonNullable<
      Express.Request['auth']
    >['role'],
  };
  next();
};

interface UseCaseOverrides {
  listIncidents?: ReturnType<typeof vi.fn>;
  reportIncident?: ReturnType<typeof vi.fn>;
  resolveIncident?: ReturnType<typeof vi.fn>;
  changeIncidentStatus?: ReturnType<typeof vi.fn>;
}

const buildApp = (overrides: UseCaseOverrides = {}) => {
  const useCases = {
    listIncidents:
      overrides.listIncidents ??
      vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0, nextCursor: null },
      }),
    reportIncident: overrides.reportIncident ?? vi.fn().mockResolvedValue(sampleIncident),
    resolveIncident:
      overrides.resolveIncident ??
      vi.fn().mockResolvedValue({ ...sampleIncident, status: 'resolved', version: 1 }),
    changeIncidentStatus:
      overrides.changeIncidentStatus ??
      vi.fn().mockResolvedValue({ ...sampleIncident, status: 'investigating', version: 1 }),
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/incidents',
    createIncidentRouter(testAuthenticate, {
      listIncidents: createListIncidentsController(useCases.listIncidents),
      reportIncident: createReportIncidentController(useCases.reportIncident),
      resolveIncident: createResolveIncidentController(useCases.resolveIncident),
      changeIncidentStatus: createChangeIncidentStatusController(useCases.changeIncidentStatus),
      getIncident: (_request, response) => response.status(200).json({}),
      assignIncident: (_request, response) => response.status(200).json({}),
      getIncidentAudit: (_request, response) => response.status(200).json({ items: [] }),
      listComments: (_request, response) => response.status(200).json({ items: [] }),
      addComment: (_request, response) => response.status(201).json({}),
      deleteComment: (_request, response) => response.status(204).end(),
      listTasksForIncident: (_request, response) => response.status(200).json({ items: [] }),
      createTask: (_request, response) => response.status(201).json({}),
      archiveIncident: (_request, response) => response.status(200).json({}),
      unarchiveIncident: (_request, response) => response.status(200).json({}),
      listDeadEvents: (_request, response) => response.status(200).json({ items: [] }),
      replayDeadEvent: (_request, response) => response.status(202).end(),
    }),
  );
  app.use(errorHandler);

  return { app, useCases };
};

const validBody = {
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  affectedService: 'api',
};

describe('incident HTTP boundary', () => {
  it('rejects unauthenticated requests on every route', async () => {
    const { app } = buildApp();

    for (const call of [
      request(app).get('/api/incidents'),
      request(app).post('/api/incidents').send(validBody),
      request(app).post(`/api/incidents/${sampleIncident.id}/resolve`),
      request(app).post(`/api/incidents/${sampleIncident.id}/status`).send({ status: 'open' }),
    ]) {
      const response = await call;
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('creates an incident and answers 201 with the detail contract', async () => {
    const { app, useCases } = buildApp();

    const response = await request(app)
      .post('/api/incidents')
      .set('x-test-authenticated', 'yes')
      .send(validBody);

    expect(response.status).toBe(201);
    expect(() => incidentDetailSchema.parse(response.body)).not.toThrow();
    expect(useCases.reportIncident).toHaveBeenCalledWith({
      organizationId: organizationId.toString(),
      actorId: userId.toString(),
      actorRole: 'incident_manager',
      title: validBody.title,
      description: validBody.description,
      severity: 'critical',
      affectedService: 'api',
      assigneeId: null,
    });
  });

  it('rejects an invalid report body with 400 and touches no use case', async () => {
    const { app, useCases } = buildApp();

    const response = await request(app)
      .post('/api/incidents')
      .set('x-test-authenticated', 'yes')
      .send({ ...validBody, severity: 'catastrophic', title: '' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(useCases.reportIncident).not.toHaveBeenCalled();
  });

  it('maps application errors to their HTTP meaning', async () => {
    const cases: Array<{ error: Error; status: number; code: string }> = [
      { error: new IncidentNotFoundError(), status: 404, code: 'INCIDENT_NOT_FOUND' },
      { error: new IncidentActionForbiddenError(), status: 403, code: 'INCIDENT_ACTION_FORBIDDEN' },
      { error: new IncidentConcurrencyError(), status: 409, code: 'INCIDENT_CONCURRENCY_CONFLICT' },
    ];

    for (const testCase of cases) {
      const { app } = buildApp({
        resolveIncident: vi.fn().mockRejectedValue(testCase.error),
      });
      const response = await request(app)
        .post(`/api/incidents/${sampleIncident.id}/resolve`)
        .set('x-test-authenticated', 'yes');

      expect(response.status).toBe(testCase.status);
      expect(response.body.error.code).toBe(testCase.code);
    }
  });

  it('maps invalid lifecycle transitions to 422', async () => {
    const { app } = buildApp({
      changeIncidentStatus: vi
        .fn()
        .mockRejectedValue(new InvalidIncidentTransitionError('open', 'mitigated')),
    });

    const response = await request(app)
      .post(`/api/incidents/${sampleIncident.id}/status`)
      .set('x-test-authenticated', 'yes')
      .send({ status: 'mitigated' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('INCIDENT_INVALID_TRANSITION');
  });

  it('maps the resolved-through-status refusal to 422', async () => {
    const { app } = buildApp({
      changeIncidentStatus: vi
        .fn()
        .mockRejectedValue(new IncidentStatusChangeNotSupportedError()),
    });

    const response = await request(app)
      .post(`/api/incidents/${sampleIncident.id}/status`)
      .set('x-test-authenticated', 'yes')
      .send({ status: 'resolved' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('INCIDENT_STATUS_CHANGE_NOT_SUPPORTED');
  });

  it('resolves an incident and answers 200 with the detail contract', async () => {
    const { app, useCases } = buildApp();

    const response = await request(app)
      .post(`/api/incidents/${sampleIncident.id}/resolve`)
      .set('x-test-authenticated', 'yes')
      .set('x-test-role', 'responder');

    expect(response.status).toBe(200);
    expect(incidentDetailSchema.parse(response.body).status).toBe('resolved');
    expect(useCases.resolveIncident).toHaveBeenCalledWith({
      incidentId: sampleIncident.id,
      organizationId: organizationId.toString(),
      actorId: userId.toString(),
      actorRole: 'responder',
    });
  });

  it('lists incidents against the paginated summary contract', async () => {
    const { app } = buildApp({
      listIncidents: vi.fn().mockResolvedValue({
        items: [
          {
            id: sampleIncident.id,
            title: sampleIncident.title,
            description: sampleIncident.description,
            severity: sampleIncident.severity,
            status: sampleIncident.status,
            affectedService: sampleIncident.affectedService,
            assigneeId: null,
            createdAt: sampleIncident.createdAt,
            updatedAt: sampleIncident.updatedAt,
          },
        ],
        pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1, nextCursor: null },
      }),
    });

    const response = await request(app)
      .get('/api/incidents')
      .set('x-test-authenticated', 'yes');

    expect(response.status).toBe(200);
    expect(() =>
      paginatedResponseSchema(incidentSummarySchema).parse(response.body),
    ).not.toThrow();
  });

  it('translates assigneeId=unassigned into a null assignee filter', async () => {
    const { app, useCases } = buildApp();

    await request(app)
      .get('/api/incidents?assigneeId=unassigned')
      .set('x-test-authenticated', 'yes');

    expect(useCases.listIncidents).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: null }),
    );
  });
});
