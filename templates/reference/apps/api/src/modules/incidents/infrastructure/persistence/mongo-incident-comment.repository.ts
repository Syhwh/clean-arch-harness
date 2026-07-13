import { isValidObjectId, Types } from 'mongoose';
import type {
  IncidentComment,
  IncidentCommentRepository,
} from '../../application/ports/incident-comment.repository.js';
import {
  IncidentCommentModel,
  type IncidentCommentDocument,
} from './incident-comment.model.js';

type PersistedComment = IncidentCommentDocument & { _id: Types.ObjectId; createdAt: Date };

export const toDomainComment = (document: PersistedComment): IncidentComment => ({
  id: document._id.toString(),
  incidentId: document.incidentId.toString(),
  organizationId: document.organizationId.toString(),
  authorId: document.authorId.toString(),
  body: document.body,
  mentions: document.mentions.map((mention) => mention.toString()),
  deletedAt: document.deletedAt ?? null,
  createdAt: document.createdAt,
});

export class MongoIncidentCommentRepository implements IncidentCommentRepository {
  async listForIncident(organizationId: string, incidentId: string) {
    const documents = await IncidentCommentModel.find({
      organizationId: new Types.ObjectId(organizationId),
      incidentId: new Types.ObjectId(incidentId),
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
      .exec();
    return documents.map(toDomainComment);
  }

  async findById(commentId: string, organizationId: string) {
    if (!isValidObjectId(commentId)) return null;

    const document = await IncidentCommentModel.findOne({
      _id: commentId,
      organizationId: new Types.ObjectId(organizationId),
    })
      .lean()
      .exec();
    return document ? toDomainComment(document) : null;
  }

  async tombstone(
    commentId: string,
    organizationId: string,
    deletedBy: string,
    deletedAt: Date,
  ) {
    if (!isValidObjectId(commentId)) return false;

    const result = await IncidentCommentModel.updateOne(
      {
        _id: commentId,
        organizationId: new Types.ObjectId(organizationId),
        deletedAt: null,
      },
      { $set: { deletedAt, deletedBy: new Types.ObjectId(deletedBy) } },
    ).exec();
    return result.modifiedCount === 1;
  }
}
