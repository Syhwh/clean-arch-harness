import mongoose, { Types } from 'mongoose';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentReportUnitOfWork } from '../../application/ports/incident-report.unit-of-work.js';
import { toOutboxRecord } from '../outbox/outbox-event.mapper.js';
import { OutboxEventModel } from '../outbox/outbox-event.model.js';
import { toDomainIncident } from './incident.mapper.js';
import { IncidentModel } from './incident.model.js';

export class MongoIncidentReportUnitOfWork implements IncidentReportUnitOfWork {
  async commitReport(input: Parameters<IncidentReportUnitOfWork['commitReport']>[0]) {
    const session = await mongoose.startSession();

    try {
      let created: Incident | null = null;
      await session.withTransaction(async () => {
        const [document] = await IncidentModel.create(
          [
            {
              ...input.incident,
              organizationId: new Types.ObjectId(input.incident.organizationId),
              assigneeId: input.incident.assigneeId
                ? new Types.ObjectId(input.incident.assigneeId)
                : null,
              createdBy: new Types.ObjectId(input.incident.createdBy),
            },
          ],
          { session },
        );
        if (!document) throw new Error('Incident insert returned no document.');

        created = toDomainIncident(document);
        await OutboxEventModel.create([toOutboxRecord(input.buildEvent(created))], { session });
      });

      if (!created) throw new Error('Incident report transaction produced no document.');
      return created;
    } finally {
      await session.endSession();
    }
  }
}
