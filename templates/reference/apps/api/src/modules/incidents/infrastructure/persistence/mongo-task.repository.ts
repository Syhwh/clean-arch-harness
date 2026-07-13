import { isValidObjectId, Types } from 'mongoose';
import type { Task } from '../../domain/task.entity.js';
import type { MyTaskItem, TaskRepository } from '../../application/ports/task.repository.js';
import { IncidentModel } from './incident.model.js';
import { TaskModel, type TaskDocument } from './task.model.js';

type PersistedTask = TaskDocument & {
  _id: Types.ObjectId;
  __v: number;
  createdAt: Date;
  updatedAt: Date;
};

export const toDomainTask = (document: PersistedTask): Task => ({
  id: document._id.toString(),
  version: document.__v,
  organizationId: document.organizationId.toString(),
  incidentId: document.incidentId.toString(),
  title: document.title,
  description: document.description ?? null,
  status: document.status,
  assigneeId: document.assigneeId?.toString() ?? null,
  dueAt: document.dueAt ?? null,
  createdBy: document.createdBy.toString(),
  createdAt: document.createdAt,
  updatedAt: document.updatedAt,
});

export class MongoTaskRepository implements TaskRepository {
  async findById(taskId: string, organizationId: string): Promise<Task | null> {
    if (!isValidObjectId(taskId) || !isValidObjectId(organizationId)) return null;

    const document = await TaskModel.findOne({
      _id: taskId,
      organizationId: new Types.ObjectId(organizationId),
    })
      .lean()
      .exec();
    return document ? toDomainTask(document) : null;
  }

  async listForIncident(organizationId: string, incidentId: string): Promise<Task[]> {
    const documents = await TaskModel.find({
      organizationId: new Types.ObjectId(organizationId),
      incidentId: new Types.ObjectId(incidentId),
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
      .exec();
    return documents.map(toDomainTask);
  }

  async listOpenForAssignee(
    organizationId: string,
    assigneeId: string,
  ): Promise<MyTaskItem[]> {
    if (!isValidObjectId(assigneeId)) return [];

    const documents = await TaskModel.find({
      organizationId: new Types.ObjectId(organizationId),
      assigneeId: new Types.ObjectId(assigneeId),
      status: { $ne: 'done' },
    })
      .sort({ dueAt: 1, createdAt: 1 })
      .lean()
      .exec();
    if (documents.length === 0) return [];

    // Archived incidents are closed work; their tasks leave the personal
    // queue. Fetching only active incidents doubles as the exclusion filter.
    const incidents = await IncidentModel.find({
      _id: { $in: documents.map((document) => document.incidentId) },
      archivedAt: null,
    })
      .select('title')
      .lean()
      .exec();
    const titlesById = new Map(
      incidents.map((incident) => [incident._id.toString(), incident.title]),
    );

    return documents
      .filter((document) => titlesById.has(document.incidentId.toString()))
      .map((document) => ({
        id: document._id.toString(),
        incidentId: document.incidentId.toString(),
        incidentTitle: titlesById.get(document.incidentId.toString()) ?? 'Unknown incident',
        title: document.title,
        status: document.status,
        dueAt: document.dueAt ?? null,
        createdAt: document.createdAt,
      }));
  }
}
