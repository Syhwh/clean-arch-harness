import { Types } from 'mongoose';
import type {
  NotificationInput,
  NotificationRepository,
  NotificationView,
} from '../../application/ports/notification.repository.js';
import { NotificationModel } from './notification.model.js';

export class MongoNotificationRepository implements NotificationRepository {
  async createMany(notifications: NotificationInput[]): Promise<void> {
    if (notifications.length === 0) return;

    await NotificationModel.bulkWrite(
      notifications.map((notification) => ({
        updateOne: {
          filter: { eventId: notification.eventId, userId: new Types.ObjectId(notification.userId) },
          update: {
            $setOnInsert: {
              eventId: notification.eventId,
              userId: new Types.ObjectId(notification.userId),
              organizationId: new Types.ObjectId(notification.organizationId),
              type: notification.type,
              incidentId: new Types.ObjectId(notification.incidentId),
              actorId: new Types.ObjectId(notification.actorId),
              message: notification.message,
              readAt: null,
              emailedAt: null,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  async listUnemailedForEvent(eventId: string) {
    const documents = await NotificationModel.find({ eventId, emailedAt: null })
      .lean()
      .exec();

    return documents.map((document) => ({
      id: document._id.toString(),
      eventId: document.eventId,
      userId: document.userId.toString(),
      organizationId: document.organizationId.toString(),
      type: document.type,
      incidentId: document.incidentId.toString(),
      actorId: document.actorId.toString(),
      message: document.message,
    }));
  }

  async markEmailed(notificationId: string, emailedAt: Date): Promise<boolean> {
    const result = await NotificationModel.updateOne(
      { _id: new Types.ObjectId(notificationId), emailedAt: null },
      { $set: { emailedAt } },
    ).exec();
    return result.modifiedCount === 1;
  }

  async listForUser(
    userId: string,
    organizationId: string,
    limit: number,
  ): Promise<NotificationView[]> {
    const documents = await NotificationModel.find({
      userId: new Types.ObjectId(userId),
      organizationId: new Types.ObjectId(organizationId),
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean()
      .exec();

    return documents.map((document) => ({
      id: document._id.toString(),
      type: document.type,
      incidentId: document.incidentId.toString(),
      message: document.message,
      readAt: document.readAt ?? null,
      createdAt: document.createdAt,
    }));
  }

  async countUnread(userId: string, organizationId: string): Promise<number> {
    return NotificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      organizationId: new Types.ObjectId(organizationId),
      readAt: null,
    }).exec();
  }

  async markRead(
    userId: string,
    organizationId: string,
    readAt: Date,
    ids?: string[],
  ): Promise<void> {
    await NotificationModel.updateMany(
      {
        userId: new Types.ObjectId(userId),
        organizationId: new Types.ObjectId(organizationId),
        readAt: null,
        ...(ids ? { _id: { $in: ids.map((id) => new Types.ObjectId(id)) } } : {}),
      },
      { $set: { readAt } },
    ).exec();
  }
}
