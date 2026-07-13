import { z } from 'zod';
import { objectIdSchema } from './incidents.js';

export const taskStatuses = ['todo', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof taskStatuses)[number];

export const taskSchema = z.object({
  id: z.string(),
  incidentId: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.enum(taskStatuses),
  assigneeId: z.string().nullable(),
  dueAt: z.string().nullable(),
  createdBy: z.string(),
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Task = z.infer<typeof taskSchema>;

export const taskListResponseSchema = z.object({
  items: z.array(taskSchema),
});
export type TaskListResponse = z.infer<typeof taskListResponseSchema>;

export const createTaskRequestSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2_000).optional(),
  assigneeId: objectIdSchema.nullish(),
  dueAt: z.iso.datetime().nullish(),
});
export type CreateTaskRequest = z.infer<typeof createTaskRequestSchema>;

export const changeTaskStatusRequestSchema = z.object({
  status: z.enum(taskStatuses),
});
export type ChangeTaskStatusRequest = z.infer<typeof changeTaskStatusRequestSchema>;

export const assignTaskRequestSchema = z.object({
  assigneeId: objectIdSchema.nullable(),
});
export type AssignTaskRequest = z.infer<typeof assignTaskRequestSchema>;

export const updateTaskRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(2_000).nullish(),
    dueAt: z.iso.datetime().nullish(),
  })
  .refine(
    (value) => value.title !== undefined || value.description !== undefined || value.dueAt !== undefined,
    { message: 'Provide at least one field to update.' },
  );
export type UpdateTaskRequest = z.infer<typeof updateTaskRequestSchema>;

export const myTaskSchema = z.object({
  id: z.string(),
  incidentId: z.string(),
  incidentTitle: z.string(),
  title: z.string(),
  status: z.enum(taskStatuses),
  dueAt: z.string().nullable(),
  createdAt: z.string(),
});
export type MyTask = z.infer<typeof myTaskSchema>;

export const myTasksResponseSchema = z.object({
  items: z.array(myTaskSchema),
});
export type MyTasksResponse = z.infer<typeof myTasksResponseSchema>;
