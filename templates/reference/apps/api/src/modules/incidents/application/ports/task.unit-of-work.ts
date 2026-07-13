import type { CreateTaskInput, Task } from '../../domain/task.entity.js';
import type { IncidentApplicationEvent, TaskCreatedEvent } from '../events/incident.events.js';

/** Creates the task and its task.created outbox event in one transaction. */
export interface TaskCreateUnitOfWork {
  commitCreate(input: {
    task: CreateTaskInput;
    buildEvent: (created: Task) => TaskCreatedEvent;
  }): Promise<Task>;
}

/**
 * Commits a task mutation (status, assignee, or detail change) with its
 * outbox event, guarded by the expected version.
 */
export interface TaskMutationUnitOfWork {
  commitMutation(input: {
    task: Task;
    expectedVersion: number;
    event: IncidentApplicationEvent | null;
  }): Promise<Task>;
}
