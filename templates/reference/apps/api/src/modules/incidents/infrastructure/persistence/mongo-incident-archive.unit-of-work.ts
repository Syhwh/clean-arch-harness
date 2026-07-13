import mongoose, { type HydratedDocument } from 'mongoose';
import { IncidentConcurrencyError } from '../../application/errors/incident.errors.js';
import type { IncidentArchiveUnitOfWork } from '../../application/ports/incident-archive.unit-of-work.js';
import { toOutboxRecord } from '../outbox/outbox-event.mapper.js';
import { OutboxEventModel } from '../outbox/outbox-event.model.js';
import { toDomainIncident } from './incident.mapper.js';
import { IncidentModel, type Incident as IncidentPersistence } from './incident.model.js';

export class MongoIncidentArchiveUnitOfWork implements IncidentArchiveUnitOfWork {
  async commitArchiveState(
    input: Parameters<IncidentArchiveUnitOfWork['commitArchiveState']>[0],
  ) {
    const session = await mongoose.startSession();

    try {
      let savedIncident: HydratedDocument<IncidentPersistence> | null = null;
      await session.withTransaction(async () => {
        savedIncident = await IncidentModel.findOneAndUpdate(
          {
            _id: input.incident.id,
            organizationId: input.incident.organizationId,
            __v: input.expectedVersion,
            archivedAt: input.expectArchived ? { $ne: null } : null,
          },
          {
            $set: { archivedAt: input.incident.archivedAt },
            $inc: { __v: 1 },
          },
          { new: true, runValidators: true, session },
        ).exec();

        if (!savedIncident) throw new IncidentConcurrencyError();

        await OutboxEventModel.create([toOutboxRecord(input.event)], { session });
      });

      if (!savedIncident) throw new IncidentConcurrencyError();
      return toDomainIncident(savedIncident);
    } finally {
      await session.endSession();
    }
  }
}
