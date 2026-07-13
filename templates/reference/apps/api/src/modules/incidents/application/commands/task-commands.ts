import type { TaskStatus } from '@incidentflow/contracts';
import { ArchivedIncidentError } from '../../domain/incident.lifecycle.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { Task } from '../../domain/task.entity.js';
import { transitionTask } from '../../domain/task.lifecycle.js';
import {
  AssigneeNotEligibleError,
  IncidentNotFoundError,
  TaskNotFoundError,
} from '../errors/incident.errors.js';
import {
  createTaskAssignedEvent,
  createTaskCreatedEvent,
  createTaskStatusChangedEvent,
} from '../events/incident.events.js';
import type { MemberDirectory } from '../ports/member-directory.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import type { TaskRepository } from '../ports/task.repository.js';
import type {
  TaskCreateUnitOfWork,
  TaskMutationUnitOfWork,
} from '../ports/task.unit-of-work.js';
import {
  assertCanAssignTask,
  assertCanCreateTask,
  assertCanWorkTask,
  type IncidentActorRole,
} from '../policies/incident-authorization.policy.js';

interface TaskActor {
  organizationId: string;
  actorId: string;
  actorRole: IncidentActorRole;
}

interface TaskCommandDependencies {
  incidentRepository: IncidentRepository;
  taskRepository: TaskRepository;
  memberDirectory: MemberDirectory;
  createUnitOfWork: TaskCreateUnitOfWork;
  mutationUnitOfWork: TaskMutationUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

/** Tasks on archived incidents are frozen along with the incident itself. */
const loadWorkableIncident = async (
  incidents: IncidentRepository,
  incidentId: string,
  organizationId: string,
) => {
  const incident = await incidents.findById(incidentId, organizationId);
  if (!incident) throw new IncidentNotFoundError();
  if (incident.archivedAt) throw new ArchivedIncidentError();
  return incident;
};

const loadTask = async (
  dependencies: TaskCommandDependencies,
  taskId: string,
  organizationId: string,
): Promise<Task> => {
  const task = await dependencies.taskRepository.findById(taskId, organizationId);
  if (!task) throw new TaskNotFoundError();
  await loadWorkableIncident(dependencies.incidentRepository, task.incidentId, organizationId);
  return task;
};

const assertEligibleAssignee = async (
  memberDirectory: MemberDirectory,
  assigneeId: string | null,
  organizationId: string,
) => {
  if (assigneeId === null) return;
  if (!(await memberDirectory.isActiveMember(assigneeId, organizationId))) {
    throw new AssigneeNotEligibleError();
  }
};

export interface CreateTaskCommand extends TaskActor {
  incidentId: string;
  title: string;
  description: string | null;
  assigneeId: string | null;
  dueAt: Date | null;
}

export const createCreateTask = (dependencies: TaskCommandDependencies) =>
  async (command: CreateTaskCommand) => {
    assertCanCreateTask({ id: command.actorId, role: command.actorRole });
    await loadWorkableIncident(
      dependencies.incidentRepository,
      command.incidentId,
      command.organizationId,
    );
    await assertEligibleAssignee(
      dependencies.memberDirectory,
      command.assigneeId,
      command.organizationId,
    );

    return dependencies.createUnitOfWork.commitCreate({
      task: {
        organizationId: command.organizationId,
        incidentId: command.incidentId,
        title: command.title,
        description: command.description,
        assigneeId: command.assigneeId,
        dueAt: command.dueAt,
        createdBy: command.actorId,
      },
      buildEvent: (created) =>
        createTaskCreatedEvent(
          {
            incidentId: created.incidentId,
            organizationId: created.organizationId,
            actorId: command.actorId,
            taskId: created.id,
            assigneeId: created.assigneeId,
          },
          dependencies.clock,
          dependencies.ids,
        ),
    });
  };

export type CreateTask = ReturnType<typeof createCreateTask>;

export interface ChangeTaskStatusCommand extends TaskActor {
  taskId: string;
  targetStatus: TaskStatus;
}

export const createChangeTaskStatus = (dependencies: TaskCommandDependencies) =>
  async (command: ChangeTaskStatusCommand) => {
    const task = await loadTask(dependencies, command.taskId, command.organizationId);
    assertCanWorkTask({ id: command.actorId, role: command.actorRole }, task.assigneeId);

    const changed = transitionTask(task, command.targetStatus);
    return dependencies.mutationUnitOfWork.commitMutation({
      task: changed,
      expectedVersion: task.version,
      event: createTaskStatusChangedEvent(
        {
          incidentId: task.incidentId,
          organizationId: task.organizationId,
          actorId: command.actorId,
          taskId: task.id,
          previousStatus: task.status,
          newStatus: changed.status,
        },
        dependencies.clock,
        dependencies.ids,
      ),
    });
  };

export type ChangeTaskStatus = ReturnType<typeof createChangeTaskStatus>;

export interface AssignTaskCommand extends TaskActor {
  taskId: string;
  assigneeId: string | null;
}

export const createAssignTask = (dependencies: TaskCommandDependencies) =>
  async (command: AssignTaskCommand) => {
    assertCanAssignTask({ id: command.actorId, role: command.actorRole });
    const task = await loadTask(dependencies, command.taskId, command.organizationId);
    await assertEligibleAssignee(
      dependencies.memberDirectory,
      command.assigneeId,
      command.organizationId,
    );

    const changed: Task = { ...task, assigneeId: command.assigneeId };
    return dependencies.mutationUnitOfWork.commitMutation({
      task: changed,
      expectedVersion: task.version,
      event: createTaskAssignedEvent(
        {
          incidentId: task.incidentId,
          organizationId: task.organizationId,
          actorId: command.actorId,
          taskId: task.id,
          previousAssigneeId: task.assigneeId,
          assigneeId: command.assigneeId,
          status: task.status,
        },
        dependencies.clock,
        dependencies.ids,
      ),
    });
  };

export type AssignTask = ReturnType<typeof createAssignTask>;

export interface UpdateTaskCommand extends TaskActor {
  taskId: string;
  title?: string;
  description?: string | null;
  dueAt?: Date | null;
}

export const createUpdateTask = (dependencies: TaskCommandDependencies) =>
  async (command: UpdateTaskCommand) => {
    const task = await loadTask(dependencies, command.taskId, command.organizationId);
    assertCanWorkTask({ id: command.actorId, role: command.actorRole }, task.assigneeId);

    const changed: Task = {
      ...task,
      title: command.title ?? task.title,
      description: command.description === undefined ? task.description : command.description,
      dueAt: command.dueAt === undefined ? task.dueAt : command.dueAt,
    };
    // Detail edits are not part of the incident story: no event.
    return dependencies.mutationUnitOfWork.commitMutation({
      task: changed,
      expectedVersion: task.version,
      event: null,
    });
  };

export type UpdateTask = ReturnType<typeof createUpdateTask>;
