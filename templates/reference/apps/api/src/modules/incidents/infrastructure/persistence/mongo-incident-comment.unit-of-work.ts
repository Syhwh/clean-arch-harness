import mongoose, { Types } from 'mongoose';
import type { IncidentComment } from '../../application/ports/incident-comment.repository.js';
import type { IncidentCommentUnitOfWork } from '../../application/ports/incident-comment.unit-of-work.js';
import { toOutboxRecord } from '../outbox/outbox-event.mapper.js';
import { OutboxEventModel } from '../outbox/outbox-event.model.js';
import { IncidentCommentModel } from './incident-comment.model.js';
import { guardActiveIncidentInTransaction } from './incident-write.guard.js';
import { toDomainComment } from './mongo-incident-comment.repository.js';

export class MongoIncidentCommentUnitOfWork implements IncidentCommentUnitOfWork {
  async commitComment(input: Parameters<IncidentCommentUnitOfWork['commitComment']>[0]) {
    const session = await mongoose.startSession();

    try {
      let created: IncidentComment | null = null;
      await session.withTransaction(async () => {
        await guardActiveIncidentInTransaction(
          session,
          input.comment.incidentId,
          input.comment.organizationId,
        );

        const [document] = await IncidentCommentModel.create(
          [
            {
              incidentId: new Types.ObjectId(input.comment.incidentId),
              organizationId: new Types.ObjectId(input.comment.organizationId),
              authorId: new Types.ObjectId(input.comment.authorId),
              body: input.comment.body,
              mentions: input.comment.mentions.map((mention) => new Types.ObjectId(mention)),
            },
          ],
          { session },
        );
        if (!document) throw new Error('Comment insert returned no document.');

        created = toDomainComment(document.toObject());
        await OutboxEventModel.create([toOutboxRecord(input.buildEvent(created))], { session });
      });

      if (!created) throw new Error('Comment transaction did not complete.');
      return created;
    } finally {
      await session.endSession();
    }
  }
}
