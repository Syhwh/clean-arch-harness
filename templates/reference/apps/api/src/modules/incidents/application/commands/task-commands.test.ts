import { describe, expect, it, vi } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { Task } from '../../domain/task.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { TaskRepository } from '../ports/task.repository.js';
import type {
  TaskCreateUnitOfWork,
  TaskMutationUnitOfWork,
} from '../ports/task.unit-of-work.js';
import {
  createAssignTask,
  createChangeTaskStatus,
  createCreateTask,
  createUpdateTask,
} from './task-commands.js';

const incident: Incident = {
  id: 'incident-1',
  version: 1,
  organizationId: 'organization-1',
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'investigating',
  affectedService: 'api',
  assigneeId: null,
  createdBy: 'user-1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  archivedAt: null,
};

const task: Task = {
  id: 'task-1',
  version: 2,
  organizationId: 'organization-1',
  incidentId: 'incident-1',
  title: 'Roll back deploy',
  description: null,
  status: 'todo',
  assigneeId: 'user-responder',
  dueAt: null,
  createdBy: 'user-manager',
  createdAt: new Date('2026-01-01T01:00:00Z'),
  updatedAt: new Date('2026-01-01T01:00:00Z'),
};

const setup = (
  options: { incident?: Incident | null; task?: Task | null; activeMember?: boolean } = {},
) => {
  const builtEvents: unknown[] = [];
  const dependencies = {
    incidentRepository: {
      findById: vi
        .fn()
        .mockResolvedValue(options.incident === undefined ? incident : options.incident),
    } satisfies IncidentRepository,
    taskRepository: {
      findById: vi.fn().mockResolvedValue(options.task === undefined ? task : options.task),
      listForIncident: vi.fn(),
      listOpenForAssignee: vi.fn(),
    } satisfies TaskRepository,
    memberDirectory: {
      isActiveMember: vi.fn().mockResolvedValue(options.activeMember ?? true),
      filterActiveMembers: vi.fn().mockResolvedValue([]),
    },
    createUnitOfWork: {
      commitCreate: vi.fn(async (input) => {
        const created: Task = {
          ...input.task,
          id: 'task-1',
          version: 0,
          status: 'todo',
          createdAt: new Date('2026-01-02T00:00:00Z'),
          updatedAt: new Date('2026-01-02T00:00:00Z'),
        };
        builtEvents.push(input.buildEvent(created));
        return created;
      }),
    } satisfies TaskCreateUnitOfWork,
    mutationUnitOfWork: {
      commitMutation: vi.fn(async ({ task: changed, event }) => {
        if (event) builtEvents.push(event);
        return { ...changed, version: changed.version + 1 };
      }),
    } satisfies TaskMutationUnitOfWork,
    clock: { now: () => new Date('2026-01-02T00:00:00Z') },
    ids: { next: () => 'event-1' },
  };

  return {
    dependencies,
    builtEvents,
    createTask: createCreateTask(dependencies),
    changeStatus: createChangeTaskStatus(dependencies),
    assignTask: createAssignTask(dependencies),
    updateTask: createUpdateTask(dependencies),
  };
};

const actor = {
  organizationId: 'organization-1',
  actorId: 'user-manager',
  actorRole: 'incident_manager' as const,
};

describe('create task command', () => {
  it('creates the task with its task.created event (assignee validated)', async () => {
    const { createTask, builtEvents, dependencies } = setup();

    const created = await createTask({
      ...actor,
      incidentId: 'incident-1',
      title: 'Roll back deploy',
      description: null,
      assigneeId: 'user-responder',
      dueAt: null,
    });

    expect(created.status).toBe('todo');
    expect(dependencies.memberDirectory.isActiveMember).toHaveBeenCalledWith(
      'user-responder',
      'organization-1',
    );
    expect(builtEvents[0]).toMatchObject({
      type: 'task.created',
      data: { taskId: 'task-1', assigneeId: 'user-responder' },
    });
  });

  it('refuses viewers, archived incidents, and ineligible assignees', async () => {
    const base = {
      incidentId: 'incident-1',
      title: 'T',
      description: null,
      assigneeId: null,
      dueAt: null,
    };

    await expect(
      setup().createTask({ ...actor, ...base, actorRole: 'viewer' }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });

    await expect(
      setup({
        incident: { ...incident, archivedAt: new Date() },
      }).createTask({ ...actor, ...base }),
    ).rejects.toMatchObject({ name: 'ArchivedIncidentError' });

    await expect(
      setup({ activeMember: false }).createTask({
        ...actor,
        ...base,
        assigneeId: 'user-gone',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ASSIGNEE_NOT_ELIGIBLE' });
  });
});

describe('change task status command', () => {
  it('walks the FSM and emits task.status-changed', async () => {
    const { changeStatus, builtEvents } = setup();

    const changed = await changeStatus({ ...actor, taskId: 'task-1', targetStatus: 'in_progress' });

    expect(changed.status).toBe('in_progress');
    expect(builtEvents[0]).toMatchObject({
      type: 'task.status-changed',
      data: { previousStatus: 'todo', newStatus: 'in_progress' },
    });
  });

  it('rejects illegal transitions and unrelated responders', async () => {
    await expect(
      setup().changeStatus({ ...actor, taskId: 'task-1', targetStatus: 'done' }),
    ).rejects.toMatchObject({ name: 'InvalidTaskTransitionError' });

    await expect(
      setup().changeStatus({
        organizationId: 'organization-1',
        actorId: 'user-somebody',
        actorRole: 'responder',
        taskId: 'task-1',
        targetStatus: 'in_progress',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });
  });

  it('lets the assigned responder work their own task', async () => {
    const { changeStatus } = setup();

    await expect(
      changeStatus({
        organizationId: 'organization-1',
        actorId: 'user-responder',
        actorRole: 'responder',
        taskId: 'task-1',
        targetStatus: 'in_progress',
      }),
    ).resolves.toMatchObject({ status: 'in_progress' });
  });

  it('answers 404-shaped errors for unknown tasks', async () => {
    await expect(
      setup({ task: null }).changeStatus({ ...actor, taskId: 'ghost', targetStatus: 'in_progress' }),
    ).rejects.toMatchObject({ code: 'TASK_NOT_FOUND' });
  });
});

describe('assign task command', () => {
  it('is coordinator-only and emits task.assigned', async () => {
    const { assignTask, builtEvents } = setup();

    await assignTask({ ...actor, taskId: 'task-1', assigneeId: 'user-responder' });
    expect(builtEvents[0]).toMatchObject({
      type: 'task.assigned',
      data: { assigneeId: 'user-responder', status: 'todo' },
    });

    await expect(
      setup().assignTask({
        organizationId: 'organization-1',
        actorId: 'user-responder',
        actorRole: 'responder',
        taskId: 'task-1',
        assigneeId: 'user-responder',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });
  });
});

describe('update task command', () => {
  it('updates details without emitting an event', async () => {
    const { updateTask, builtEvents } = setup();

    const changed = await updateTask({
      ...actor,
      taskId: 'task-1',
      title: 'Roll back deploy v2',
      dueAt: new Date('2026-01-05T00:00:00Z'),
    });

    expect(changed.title).toBe('Roll back deploy v2');
    expect(changed.dueAt).toEqual(new Date('2026-01-05T00:00:00Z'));
    expect(builtEvents).toHaveLength(0);
  });
});
