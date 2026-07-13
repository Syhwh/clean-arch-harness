import type { Task } from '../../domain/task.entity.js';

export interface MyTaskItem {
  id: string;
  incidentId: string;
  incidentTitle: string;
  title: string;
  status: Task['status'];
  dueAt: Date | null;
  createdAt: Date;
}

export interface TaskRepository {
  findById(taskId: string, organizationId: string): Promise<Task | null>;
  listForIncident(organizationId: string, incidentId: string): Promise<Task[]>;
  /** Open (not done) tasks assigned to the user, joined with incident titles. */
  listOpenForAssignee(organizationId: string, assigneeId: string): Promise<MyTaskItem[]>;
}
