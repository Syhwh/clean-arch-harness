import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../../shared/http/require-role.js';
import { translateIncidentErrors } from './incident-error.translator.js';
import type { TaskControllers } from './task.controller.js';

export interface IncidentRouterControllers {
  listIncidents: RequestHandler;
  getIncident: RequestHandler;
  getIncidentAudit: RequestHandler;
  listComments: RequestHandler;
  addComment: RequestHandler;
  deleteComment: RequestHandler;
  listTasksForIncident: RequestHandler;
  createTask: RequestHandler;
  reportIncident: RequestHandler;
  resolveIncident: RequestHandler;
  changeIncidentStatus: RequestHandler;
  assignIncident: RequestHandler;
  archiveIncident: RequestHandler;
  unarchiveIncident: RequestHandler;
  listDeadEvents: RequestHandler;
  replayDeadEvent: RequestHandler;
}

/**
 * Authentication is injected so the composition root decides which identity
 * mechanism guards the module; the router only decides that every incident
 * route requires one.
 */
export const createIncidentRouter = (
  authenticate: RequestHandler,
  controllers: IncidentRouterControllers,
) => {
  const router = Router();

  router.use(authenticate);
  // Registered before the /:id routes so "outbox" is never read as an id.
  router.get('/outbox/dead', requireRole('organization_admin'), controllers.listDeadEvents);
  router.post(
    '/outbox/:eventId/replay',
    requireRole('organization_admin'),
    controllers.replayDeadEvent,
  );
  router.get('/', controllers.listIncidents);
  router.post('/', controllers.reportIncident);
  router.get('/:id', controllers.getIncident);
  router.get('/:id/audit', controllers.getIncidentAudit);
  router.get('/:id/comments', controllers.listComments);
  router.post('/:id/comments', controllers.addComment);
  router.delete('/:id/comments/:commentId', controllers.deleteComment);
  router.get('/:id/tasks', controllers.listTasksForIncident);
  router.post('/:id/tasks', controllers.createTask);
  router.post('/:id/resolve', controllers.resolveIncident);
  router.post('/:id/status', controllers.changeIncidentStatus);
  router.post('/:id/assign', controllers.assignIncident);
  router.post('/:id/archive', controllers.archiveIncident);
  router.post('/:id/unarchive', controllers.unarchiveIncident);
  router.use(translateIncidentErrors);

  return router;
};

/** Task actions addressed by task id, mounted at /api/tasks. */
export const createTaskRouter = (
  authenticate: RequestHandler,
  controllers: TaskControllers,
) => {
  const router = Router();

  router.use(authenticate);
  router.get('/mine', controllers.mine);
  router.post('/:taskId/status', controllers.changeStatus);
  router.post('/:taskId/assign', controllers.assign);
  router.patch('/:taskId', controllers.update);
  router.use(translateIncidentErrors);

  return router;
};
