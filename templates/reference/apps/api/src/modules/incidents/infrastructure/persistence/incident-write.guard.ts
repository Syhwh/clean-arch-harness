import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { ArchivedIncidentError } from '../../domain/incident.lifecycle.js';
import { IncidentModel } from './incident.model.js';

/**
 * Guard for child writes (comments, tasks): inside the child's transaction,
 * conditionally *write* the parent incident. The write matters twice over —
 * it re-checks `archivedAt` against the transaction snapshot, and because
 * the archive transaction also writes the incident document, a concurrent
 * archive forces a write conflict so one side retries against committed
 * state. A read-only re-check would still be write-skew prone.
 *
 * Side effect, embraced: discussion and task activity bump `updatedAt`,
 * which is exactly what the "recently updated" sort should reflect.
 */
export async function guardActiveIncidentInTransaction(
  session: ClientSession,
  incidentId: string,
  organizationId: string,
): Promise<void> {
  const result = await IncidentModel.updateOne(
    {
      _id: new Types.ObjectId(incidentId),
      organizationId: new Types.ObjectId(organizationId),
      archivedAt: null,
    },
    { $currentDate: { updatedAt: true } },
    { session, timestamps: false },
  ).exec();

  if (result.matchedCount !== 1) throw new ArchivedIncidentError();
}
