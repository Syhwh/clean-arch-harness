import type { TaskStatus } from '@incidentflow/contracts';

/** Remediation/follow-up work item belonging to an incident. */
export interface Task {
  id: string;
  version: number;
  organizationId: string;
  incidentId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  assigneeId: string | null;
  dueAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type CreateTaskInput = Omit<
  Task,
  'id' | 'version' | 'status' | 'createdAt' | 'updatedAt'
>;
