import type { TaskStatus } from '@incidentflow/contracts';
import type { Task } from './task.entity.js';

const allowedTransitions: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
  todo: ['in_progress'],
  in_progress: ['todo', 'done'],
  done: ['in_progress'],
};

export class InvalidTaskTransitionError extends Error {
  public constructor(
    public readonly currentStatus: TaskStatus,
    public readonly requestedStatus: TaskStatus,
  ) {
    super(`Task cannot transition from ${currentStatus} to ${requestedStatus}.`);
    this.name = 'InvalidTaskTransitionError';
  }
}

export const transitionTask = (task: Task, requestedStatus: TaskStatus): Task => {
  if (!allowedTransitions[task.status].includes(requestedStatus)) {
    throw new InvalidTaskTransitionError(task.status, requestedStatus);
  }

  return { ...task, status: requestedStatus };
};
