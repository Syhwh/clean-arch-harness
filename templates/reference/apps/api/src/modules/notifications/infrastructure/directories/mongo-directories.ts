import { isValidObjectId } from 'mongoose';
import type {
  IncidentTitleDirectory,
  RecipientDirectory,
} from '../../application/ports/directories.js';
import { IncidentModel } from '../../../incidents/infrastructure/persistence/incident.model.js';
import { UserModel } from '../../../users/user.model.js';

export class MongoRecipientDirectory implements RecipientDirectory {
  async findRecipient(userId: string) {
    if (!isValidObjectId(userId)) return null;

    const user = await UserModel.findById(userId).lean().exec();
    return user ? { email: user.email, displayName: user.displayName } : null;
  }
}

export class MongoIncidentTitleDirectory implements IncidentTitleDirectory {
  async getTitle(incidentId: string) {
    if (!isValidObjectId(incidentId)) return null;

    const incident = await IncidentModel.findById(incidentId).select('title').lean().exec();
    return incident?.title ?? null;
  }
}
