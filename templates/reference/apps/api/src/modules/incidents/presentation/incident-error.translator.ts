import type { ErrorRequestHandler } from 'express';
import {
  ArchivedIncidentError,
  IncidentNotArchivableError,
  IncidentNotArchivedError,
  InvalidIncidentTransitionError,
} from '../domain/incident.lifecycle.js';
import { InvalidTaskTransitionError } from '../domain/task.lifecycle.js';
import {
  AssigneeNotEligibleError,
  CommentNotFoundError,
  IncidentActionForbiddenError,
  IncidentConcurrencyError,
  IncidentNotFoundError,
  IncidentStatusChangeNotSupportedError,
  MentionInvalidError,
  TaskNotFoundError,
} from '../application/errors/incident.errors.js';
import { InvalidIncidentQueryError } from '../application/queries/list-incidents.js';
import { AppError } from '../../../shared/errors/app-error.js';

const toAppError = (error: unknown): AppError | null => {
  if (error instanceof IncidentNotFoundError) {
    return new AppError(404, error.code, error.message);
  }
  if (error instanceof IncidentActionForbiddenError) {
    return new AppError(403, error.code, error.message);
  }
  if (error instanceof IncidentConcurrencyError) {
    return new AppError(409, error.code, error.message);
  }
  if (error instanceof IncidentStatusChangeNotSupportedError) {
    return new AppError(422, error.code, error.message);
  }
  if (error instanceof AssigneeNotEligibleError) {
    return new AppError(422, error.code, error.message);
  }
  if (error instanceof MentionInvalidError) {
    return new AppError(422, error.code, error.message);
  }
  if (error instanceof CommentNotFoundError) {
    return new AppError(404, error.code, error.message);
  }
  if (error instanceof TaskNotFoundError) {
    return new AppError(404, error.code, error.message);
  }
  if (error instanceof InvalidTaskTransitionError) {
    return new AppError(422, 'TASK_INVALID_TRANSITION', error.message);
  }
  if (error instanceof InvalidIncidentTransitionError) {
    return new AppError(422, 'INCIDENT_INVALID_TRANSITION', error.message);
  }
  if (error instanceof ArchivedIncidentError) {
    return new AppError(422, 'INCIDENT_ARCHIVED', error.message);
  }
  if (error instanceof IncidentNotArchivableError) {
    return new AppError(422, 'INCIDENT_NOT_ARCHIVABLE', error.message);
  }
  if (error instanceof IncidentNotArchivedError) {
    return new AppError(422, 'INCIDENT_NOT_ARCHIVED', error.message);
  }
  if (error instanceof InvalidIncidentQueryError) {
    return new AppError(400, 'INCIDENT_QUERY_INVALID', error.message);
  }
  return null;
};

/**
 * Application and domain errors stay framework-free; their HTTP meaning is
 * assigned here, at the presentation edge, and nowhere else.
 */
export const translateIncidentErrors: ErrorRequestHandler = (error, _request, _response, next) => {
  next(toAppError(error) ?? error);
};
