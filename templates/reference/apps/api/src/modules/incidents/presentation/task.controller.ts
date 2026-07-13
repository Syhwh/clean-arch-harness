import type { Request, RequestHandler } from 'express';
import type { MyTasksResponse, Task as TaskContract, TaskListResponse } from '@incidentflow/contracts';
import {
  assignTaskRequestSchema,
  changeTaskStatusRequestSchema,
  createTaskRequestSchema,
  updateTaskRequestSchema,
} from '@incidentflow/contracts';
import type {
  AssignTask,
  ChangeTaskStatus,
  CreateTask,
  UpdateTask,
} from '../application/commands/task-commands.js';
import type { ListMyTasks, ListTasks } from '../application/queries/list-tasks.js';
import type { Task } from '../domain/task.entity.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';

const requireAuth = (request: Request): NonNullable<Request['auth']> => {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  return request.auth;
};

const param = (request: Request, name: string): string => {
  const value = request.params[name];
  return typeof value === 'string' ? value : '';
};

/** Typed against the shared contract so response drift breaks this build. */
const toTaskResponse = (task: Task): TaskContract => ({
  id: task.id,
  incidentId: task.incidentId,
  title: task.title,
  description: task.description,
  status: task.status,
  assigneeId: task.assigneeId,
  dueAt: task.dueAt?.toISOString() ?? null,
  createdBy: task.createdBy,
  version: task.version,
  createdAt: task.createdAt.toISOString(),
  updatedAt: task.updatedAt.toISOString(),
});

export interface TaskControllerDependencies {
  createTask: CreateTask;
  changeTaskStatus: ChangeTaskStatus;
  assignTask: AssignTask;
  updateTask: UpdateTask;
  listTasks: ListTasks;
  listMyTasks: ListMyTasks;
}

export const createTaskControllers = (deps: TaskControllerDependencies) => ({
  listForIncident: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const tasks = await deps.listTasks({
      incidentId: param(request, 'id'),
      organizationId: auth.organizationId.toString(),
    });

    const payload: TaskListResponse = { items: tasks.map(toTaskResponse) };
    response.status(200).json(payload);
  }),

  create: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = createTaskRequestSchema.parse(request.body);

    const task = await deps.createTask({
      incidentId: param(request, 'id'),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      title: body.title,
      description: body.description ?? null,
      assigneeId: body.assigneeId ?? null,
      dueAt: body.dueAt ? new Date(body.dueAt) : null,
    });

    response.status(201).json(toTaskResponse(task));
  }),

  changeStatus: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = changeTaskStatusRequestSchema.parse(request.body);

    const task = await deps.changeTaskStatus({
      taskId: param(request, 'taskId'),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      targetStatus: body.status,
    });

    response.status(200).json(toTaskResponse(task));
  }),

  assign: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = assignTaskRequestSchema.parse(request.body);

    const task = await deps.assignTask({
      taskId: param(request, 'taskId'),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      assigneeId: body.assigneeId,
    });

    response.status(200).json(toTaskResponse(task));
  }),

  update: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const body = updateTaskRequestSchema.parse(request.body);

    const task = await deps.updateTask({
      taskId: param(request, 'taskId'),
      organizationId: auth.organizationId.toString(),
      actorId: auth.userId.toString(),
      actorRole: auth.role,
      title: body.title,
      description: body.description,
      dueAt: body.dueAt === undefined ? undefined : body.dueAt ? new Date(body.dueAt) : null,
    });

    response.status(200).json(toTaskResponse(task));
  }),

  mine: asyncHandler(async (request, response) => {
    const auth = requireAuth(request);
    const tasks = await deps.listMyTasks({
      organizationId: auth.organizationId.toString(),
      userId: auth.userId.toString(),
    });

    const payload: MyTasksResponse = {
      items: tasks.map((task) => ({
        ...task,
        dueAt: task.dueAt?.toISOString() ?? null,
        createdAt: task.createdAt.toISOString(),
      })),
    };
    response.status(200).json(payload);
  }),
});

export type TaskControllers = ReturnType<typeof createTaskControllers>;
export type { RequestHandler };
