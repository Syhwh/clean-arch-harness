import mongoose, { Types, type HydratedDocument } from 'mongoose';
import type { Task } from '../../domain/task.entity.js';
import { IncidentConcurrencyError } from '../../application/errors/incident.errors.js';
import type {
  TaskCreateUnitOfWork,
  TaskMutationUnitOfWork,
} from '../../application/ports/task.unit-of-work.js';
import { toOutboxRecord } from '../outbox/outbox-event.mapper.js';
import { OutboxEventModel } from '../outbox/outbox-event.model.js';
import { guardActiveIncidentInTransaction } from './incident-write.guard.js';
import { toDomainTask } from './mongo-task.repository.js';
import { TaskModel, type TaskDocument } from './task.model.js';

export class MongoTaskCreateUnitOfWork implements TaskCreateUnitOfWork {
  async commitCreate(input: Parameters<TaskCreateUnitOfWork['commitCreate']>[0]) {
    const session = await mongoose.startSession();

    try {
      let created: Task | null = null;
      await session.withTransaction(async () => {
        await guardActiveIncidentInTransaction(
          session,
          input.task.incidentId,
          input.task.organizationId,
        );

        const [document] = await TaskModel.create(
          [
            {
              organizationId: new Types.ObjectId(input.task.organizationId),
              incidentId: new Types.ObjectId(input.task.incidentId),
              title: input.task.title,
              description: input.task.description,
              assigneeId: input.task.assigneeId
                ? new Types.ObjectId(input.task.assigneeId)
                : null,
              dueAt: input.task.dueAt,
              createdBy: new Types.ObjectId(input.task.createdBy),
            },
          ],
          { session },
        );
        if (!document) throw new Error('Task insert returned no document.');

        created = toDomainTask(document.toObject());
        await OutboxEventModel.create([toOutboxRecord(input.buildEvent(created))], { session });
      });

      if (!created) throw new Error('Task transaction did not complete.');
      return created;
    } finally {
      await session.endSession();
    }
  }
}

export class MongoTaskMutationUnitOfWork implements TaskMutationUnitOfWork {
  async commitMutation(input: Parameters<TaskMutationUnitOfWork['commitMutation']>[0]) {
    const session = await mongoose.startSession();

    try {
      let saved: HydratedDocument<TaskDocument> | null = null;
      await session.withTransaction(async () => {
        await guardActiveIncidentInTransaction(
          session,
          input.task.incidentId,
          input.task.organizationId,
        );

        saved = await TaskModel.findOneAndUpdate(
          {
            _id: input.task.id,
            organizationId: input.task.organizationId,
            __v: input.expectedVersion,
          },
          {
            $set: {
              title: input.task.title,
              description: input.task.description,
              status: input.task.status,
              assigneeId: input.task.assigneeId
                ? new Types.ObjectId(input.task.assigneeId)
                : null,
              dueAt: input.task.dueAt,
            },
            $inc: { __v: 1 },
          },
          { new: true, runValidators: true, session },
        ).exec();

        if (!saved) throw new IncidentConcurrencyError();

        if (input.event) {
          await OutboxEventModel.create([toOutboxRecord(input.event)], { session });
        }
      });

      if (!saved) throw new IncidentConcurrencyError();
      return toDomainTask(saved);
    } finally {
      await session.endSession();
    }
  }
}
