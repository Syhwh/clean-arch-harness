import type { Request, RequestHandler } from 'express';
import type {
  IncidentAuditResponse,
  IncidentCommentsResponse,
  IncidentDetail,
  IncidentSummary,
  PaginatedResponse,
} from '@incidentflow/contracts';
import type {
  ArchiveIncident,
  UnarchiveIncident,
} from '../application/commands/archive-incident.js';
import type { AddComment } from '../application/commands/add-comment.js';
import type { AssignIncident } from '../application/commands/assign-incident.js';
import type { DeleteComment } from '../application/commands/delete-comment.js';
import type { IncidentComment } from '../application/ports/incident-comment.repository.js';
import type { ListComments } from '../application/queries/list-comments.js';
import type { ChangeIncidentStatus } from '../application/commands/change-incident-status.js';
import type { ReportIncident } from '../application/commands/report-incident.js';
import type { ResolveIncident } from '../application/commands/resolve-incident.js';
import type { Incident } from '../domain/incident.entity.js';
import type { GetIncident } from '../application/queries/get-incident.js';
import type { GetIncidentAudit } from '../application/queries/get-incident-audit.js';
import type { ListIncidents } from '../application/queries/list-incidents.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';
import {
  addCommentBodySchema,
  assignIncidentBodySchema,
  changeIncidentStatusBodySchema,
  listIncidentsQuerySchema,
  reportIncidentBodySchema,
} from './incident.schemas.js';

const incidentIdParam = (request: Request): string => {
  const { id } = request.params;
  return typeof id === 'string' ? id : '';
};

const requireAuth = (request: Request): NonNullable<Request['auth']> => {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  return request.auth;
};

/** Typed against the shared contract so response drift breaks this build. */
const toIncidentDetail = (incident: Incident): IncidentDetail => ({
  id: incident.id,
  title: incident.title,
  description: incident.description,
  severity: incident.severity,
  status: incident.status,
  affectedService: incident.affectedService,
  assigneeId: incident.assigneeId,
  createdBy: incident.createdBy,
  version: incident.version,
  createdAt: incident.createdAt.toISOString(),
  updatedAt: incident.updatedAt.toISOString(),
  archivedAt: incident.archivedAt?.toISOString() ?? null,
});

export const createListIncidentsController = (listIncidents: ListIncidents): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const query = listIncidentsQuerySchema.parse(request.query);
    const result = await listIncidents({
      organizationId: auth.organizationId.toString(),
      page: query.page,
      pageSize: query.pageSize,
      status: query.status,
      severity: query.severity,
      assigneeId: query.assigneeId === 'unassigned' ? null : query.assigneeId,
      sort: query.sort,
      cursor: query.cursor,
    });

    const payload: PaginatedResponse<IncidentSummary> = {
      pagination: result.pagination,
      items: result.items.map((incident) => ({
        ...incident,
        createdAt: incident.createdAt.toISOString(),
        updatedAt: incident.updatedAt.toISOString(),
      })),
    };
    response.status(200).json(payload);
  });

export const createReportIncidentController = (reportIncident: ReportIncident): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = reportIncidentBodySchema.parse(request.body);

    const incident = await reportIncident({
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      title: body.title,
      description: body.description,
      severity: body.severity,
      affectedService: body.affectedService,
      assigneeId: body.assigneeId ?? null,
    });

    response.status(201).json(toIncidentDetail(incident));
  });

export const createResolveIncidentController = (
  resolveIncident: ResolveIncident,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const incident = await resolveIncident({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
    });

    response.status(200).json(toIncidentDetail(incident));
  });

export const createGetIncidentController = (getIncident: GetIncident): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const incident = await getIncident({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
    });

    response.status(200).json(toIncidentDetail(incident));
  });

export const createGetIncidentAuditController = (
  getIncidentAudit: GetIncidentAudit,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const entries = await getIncidentAudit({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
    });

    const payload: IncidentAuditResponse = {
      items: entries.map((entry) => ({
        ...entry,
        occurredAt: entry.occurredAt.toISOString(),
      })),
    };
    response.status(200).json(payload);
  });

export const createArchiveIncidentController = (
  archiveIncident: ArchiveIncident,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const incident = await archiveIncident({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
    });

    response.status(200).json(toIncidentDetail(incident));
  });

export const createUnarchiveIncidentController = (
  unarchiveIncident: UnarchiveIncident,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const incident = await unarchiveIncident({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
    });

    response.status(200).json(toIncidentDetail(incident));
  });

export const createAssignIncidentController = (assignIncident: AssignIncident): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = assignIncidentBodySchema.parse(request.body);

    const incident = await assignIncident({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      assigneeId: body.assigneeId,
    });

    response.status(200).json(toIncidentDetail(incident));
  });

/** Tombstones ship an empty body: the thread shows the slot, not the words. */
const toCommentResponse = (
  comment: IncidentComment,
): IncidentCommentsResponse['items'][number] => ({
  id: comment.id,
  authorId: comment.authorId,
  body: comment.deletedAt ? '' : comment.body,
  mentions: comment.deletedAt ? [] : comment.mentions,
  deleted: comment.deletedAt !== null,
  createdAt: comment.createdAt.toISOString(),
});

export const createListCommentsController = (listComments: ListComments): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);

    const comments = await listComments({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
    });

    const payload: IncidentCommentsResponse = { items: comments.map(toCommentResponse) };
    response.status(200).json(payload);
  });

export const createAddCommentController = (addComment: AddComment): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = addCommentBodySchema.parse(request.body);

    const comment = await addComment({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      body: body.body,
      mentions: body.mentions,
    });

    response.status(201).json(toCommentResponse(comment));
  });

export const createDeleteCommentController = (deleteComment: DeleteComment): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const commentId =
      typeof request.params.commentId === 'string' ? request.params.commentId : '';

    await deleteComment({
      commentId,
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
    });

    response.status(204).end();
  });

export const createChangeIncidentStatusController = (
  changeIncidentStatus: ChangeIncidentStatus,
): RequestHandler =>
  asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = changeIncidentStatusBodySchema.parse(request.body);

    const incident = await changeIncidentStatus({
      incidentId: incidentIdParam(request),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      targetStatus: body.status,
    });

    response.status(200).json(toIncidentDetail(incident));
  });
