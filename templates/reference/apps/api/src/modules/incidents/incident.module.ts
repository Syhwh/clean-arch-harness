import type { RequestHandler, Router } from 'express';
import type { Logger } from 'pino';
import {
  createArchiveIncident,
  createUnarchiveIncident,
} from './application/commands/archive-incident.js';
import { createAddComment } from './application/commands/add-comment.js';
import { createAssignIncident } from './application/commands/assign-incident.js';
import { createDeleteComment } from './application/commands/delete-comment.js';
import {
  createAssignTask,
  createChangeTaskStatus,
  createCreateTask,
  createUpdateTask,
} from './application/commands/task-commands.js';
import { createChangeIncidentStatus } from './application/commands/change-incident-status.js';
import { createReportIncident } from './application/commands/report-incident.js';
import { createResolveIncident } from './application/commands/resolve-incident.js';
import { createGetIncident } from './application/queries/get-incident.js';
import { createListComments } from './application/queries/list-comments.js';
import { createListMyTasks, createListTasks } from './application/queries/list-tasks.js';
import { createGetIncidentAudit } from './application/queries/get-incident-audit.js';
import { createListIncidents } from './application/queries/list-incidents.js';
import {
  createLogIncidentEventHandler,
  createPersistIncidentAuditHandler,
  type DurableIncidentEventHandler,
} from './infrastructure/outbox/incident-event.handlers.js';
import {
  IncidentOutboxProcessor,
  type IncidentOutboxProcessorOptions,
} from './infrastructure/outbox/incident-outbox-processor.js';
import { MongoIncidentAuditQueryRepository } from './infrastructure/outbox/mongo-incident-audit-query.repository.js';
import { MongoOutboxAdminRepository } from './infrastructure/outbox/mongo-outbox-admin.repository.js';
import { MongoIncidentArchiveUnitOfWork } from './infrastructure/persistence/mongo-incident-archive.unit-of-work.js';
import { MongoIncidentAssignmentUnitOfWork } from './infrastructure/persistence/mongo-incident-assignment.unit-of-work.js';
import { MongoIncidentCommentRepository } from './infrastructure/persistence/mongo-incident-comment.repository.js';
import { MongoIncidentCommentUnitOfWork } from './infrastructure/persistence/mongo-incident-comment.unit-of-work.js';
import { MongoMemberDirectory } from './infrastructure/persistence/mongo-member-directory.js';
import { MongoTaskRepository } from './infrastructure/persistence/mongo-task.repository.js';
import {
  MongoTaskCreateUnitOfWork,
  MongoTaskMutationUnitOfWork,
} from './infrastructure/persistence/mongo-task.unit-of-work.js';
import { MongoIncidentQueryRepository } from './infrastructure/persistence/mongo-incident-query.repository.js';
import { MongoIncidentRepository } from './infrastructure/persistence/mongo-incident.repository.js';
import { MongoIncidentReportUnitOfWork } from './infrastructure/persistence/mongo-incident-report.unit-of-work.js';
import { MongoIncidentTransitionUnitOfWork } from './infrastructure/persistence/mongo-incident-transition.unit-of-work.js';
import { SystemClock } from './infrastructure/system/clock.js';
import { UuidGenerator } from './infrastructure/system/id-generator.js';
import {
  createAddCommentController,
  createArchiveIncidentController,
  createAssignIncidentController,
  createChangeIncidentStatusController,
  createDeleteCommentController,
  createListCommentsController,
  createGetIncidentAuditController,
  createGetIncidentController,
  createListIncidentsController,
  createReportIncidentController,
  createResolveIncidentController,
  createUnarchiveIncidentController,
} from './presentation/incident.controller.js';
import {
  createListDeadEventsController,
  createReplayDeadEventController,
} from './presentation/outbox-admin.controller.js';
import { createIncidentRouter, createTaskRouter } from './presentation/incident.routes.js';
import { createTaskControllers } from './presentation/task.controller.js';
import {
  outboxEventsDeadTotal,
  outboxEventsPublishedTotal,
  outboxEventsRetriedTotal,
  setOutboxQueueDepthProvider,
} from '../../shared/metrics/metrics.js';

export interface IncidentModuleDependencies {
  logger: Logger;
  authenticate: RequestHandler;
  outbox: IncidentOutboxProcessorOptions;
  /** Extra durable consumers of the incident event stream (e.g. notifications). */
  additionalEventHandlers?: DurableIncidentEventHandler[];
}

export interface IncidentModule {
  router: Router;
  /** Task actions addressed by task id (/api/tasks). */
  taskRouter: Router;
  startEventProcessor(): void;
  stopEventProcessor(): Promise<void>;
}

/**
 * Composition root factory. Importing this file has no side effects; the
 * server builds the object graph explicitly and owns its lifecycle. Use
 * cases are intentionally not exported — other modules go through HTTP
 * (or published events), never through direct command imports.
 */
export const createIncidentModule = (dependencies: IncidentModuleDependencies): IncidentModule => {
  const incidentRepository = new MongoIncidentRepository();
  const incidentQueries = new MongoIncidentQueryRepository();
  const incidentAuditQueries = new MongoIncidentAuditQueryRepository();
  const incidentReport = new MongoIncidentReportUnitOfWork();
  const incidentTransition = new MongoIncidentTransitionUnitOfWork();
  const incidentArchive = new MongoIncidentArchiveUnitOfWork();
  const incidentAssignment = new MongoIncidentAssignmentUnitOfWork();
  const incidentComments = new MongoIncidentCommentRepository();
  const incidentCommentWrites = new MongoIncidentCommentUnitOfWork();
  const memberDirectory = new MongoMemberDirectory();
  const taskRepository = new MongoTaskRepository();
  const taskCreates = new MongoTaskCreateUnitOfWork();
  const taskMutations = new MongoTaskMutationUnitOfWork();
  const clock = new SystemClock();
  const ids = new UuidGenerator();

  const outboxAdmin = new MongoOutboxAdminRepository();
  setOutboxQueueDepthProvider(() => outboxAdmin.queueDepth());

  const outboxProcessor = new IncidentOutboxProcessor(
    [
      createPersistIncidentAuditHandler(),
      createLogIncidentEventHandler(dependencies.logger),
      ...(dependencies.additionalEventHandlers ?? []),
    ],
    clock,
    dependencies.logger,
    {
      ...dependencies.outbox,
      hooks: {
        onPublished: (type) => outboxEventsPublishedTotal.inc({ type }),
        onRetry: (type) => outboxEventsRetriedTotal.inc({ type }),
        onDeadLetter: (type) => outboxEventsDeadTotal.inc({ type }),
      },
    },
  );

  const reportIncident = createReportIncident({
    unitOfWork: incidentReport,
    memberDirectory,
    clock,
    ids,
  });
  const assignIncident = createAssignIncident({
    incidentRepository,
    memberDirectory,
    unitOfWork: incidentAssignment,
    clock,
    ids,
  });
  const resolveIncident = createResolveIncident({
    incidentRepository,
    unitOfWork: incidentTransition,
    clock,
    ids,
  });
  const changeIncidentStatus = createChangeIncidentStatus({
    incidentRepository,
    unitOfWork: incidentTransition,
    clock,
    ids,
  });
  const archiveIncident = createArchiveIncident({
    incidentRepository,
    unitOfWork: incidentArchive,
    clock,
    ids,
  });
  const unarchiveIncident = createUnarchiveIncident({
    incidentRepository,
    unitOfWork: incidentArchive,
    clock,
    ids,
  });
  const addComment = createAddComment({
    incidentRepository,
    memberDirectory,
    unitOfWork: incidentCommentWrites,
    clock,
    ids,
  });
  const deleteComment = createDeleteComment({ comments: incidentComments, clock });
  const listComments = createListComments({ incidentRepository, comments: incidentComments });
  const taskDependencies = {
    incidentRepository,
    taskRepository,
    memberDirectory,
    createUnitOfWork: taskCreates,
    mutationUnitOfWork: taskMutations,
    clock,
    ids,
  };
  const taskControllers = createTaskControllers({
    createTask: createCreateTask(taskDependencies),
    changeTaskStatus: createChangeTaskStatus(taskDependencies),
    assignTask: createAssignTask(taskDependencies),
    updateTask: createUpdateTask(taskDependencies),
    listTasks: createListTasks({ incidentRepository, taskRepository }),
    listMyTasks: createListMyTasks(taskRepository),
  });

  const listIncidents = createListIncidents(incidentQueries);
  const getIncident = createGetIncident(incidentRepository);
  const getIncidentAudit = createGetIncidentAudit({
    incidentRepository,
    auditQueries: incidentAuditQueries,
  });

  const router = createIncidentRouter(dependencies.authenticate, {
    listIncidents: createListIncidentsController(listIncidents),
    getIncident: createGetIncidentController(getIncident),
    getIncidentAudit: createGetIncidentAuditController(getIncidentAudit),
    listComments: createListCommentsController(listComments),
    addComment: createAddCommentController(addComment),
    deleteComment: createDeleteCommentController(deleteComment),
    listTasksForIncident: taskControllers.listForIncident,
    createTask: taskControllers.create,
    reportIncident: createReportIncidentController(reportIncident),
    resolveIncident: createResolveIncidentController(resolveIncident),
    changeIncidentStatus: createChangeIncidentStatusController(changeIncidentStatus),
    assignIncident: createAssignIncidentController(assignIncident),
    archiveIncident: createArchiveIncidentController(archiveIncident),
    unarchiveIncident: createUnarchiveIncidentController(unarchiveIncident),
    listDeadEvents: createListDeadEventsController(outboxAdmin),
    replayDeadEvent: createReplayDeadEventController(outboxAdmin, clock),
  });

  return {
    router,
    taskRouter: createTaskRouter(dependencies.authenticate, taskControllers),
    startEventProcessor: () => outboxProcessor.start(),
    stopEventProcessor: () => outboxProcessor.stop(),
  };
};
