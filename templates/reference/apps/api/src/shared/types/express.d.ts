import type { Types } from 'mongoose';

export {};

declare global {
  namespace Express {
    interface Request {
      id: string;
      auth?: {
        userId: Types.ObjectId;
        organizationId: Types.ObjectId;
        membershipId: Types.ObjectId;
        role: 'organization_admin' | 'incident_manager' | 'responder' | 'viewer';
      };
    }
  }
}
