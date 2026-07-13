import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { Task } from '../../domain/task.entity.js';
import { IncidentNotFoundError } from '../errors/incident.errors.js';
import type { MyTaskItem, TaskRepository } from '../ports/task.repository.js';

interface ListTasksDependencies {
  incidentRepository: IncidentRepository;
  taskRepository: TaskRepository;
}

export const createListTasks =
  (dependencies: ListTasksDependencies) =>
  async (query: { incidentId: string; organizationId: string }): Promise<Task[]> => {
    const incident = await dependencies.incidentRepository.findById(
      query.incidentId,
      query.organizationId,
    );
    if (!incident) throw new IncidentNotFoundError();

    return dependencies.taskRepository.listForIncident(query.organizationId, query.incidentId);
  };

export type ListTasks = ReturnType<typeof createListTasks>;

export const createListMyTasks =
  (taskRepository: TaskRepository) =>
  async (query: { organizationId: string; userId: string }): Promise<MyTaskItem[]> =>
    taskRepository.listOpenForAssignee(query.organizationId, query.userId);

export type ListMyTasks = ReturnType<typeof createListMyTasks>;
