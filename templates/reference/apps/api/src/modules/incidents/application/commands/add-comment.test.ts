import { describe, expect, it, vi } from 'vitest';
import type { Incident } from '../../domain/incident.entity.js';
import type { IncidentRepository } from '../../domain/incident.repository.js';
import type { IncidentComment } from '../ports/incident-comment.repository.js';
import type { IncidentCommentRepository } from '../ports/incident-comment.repository.js';
import type { IncidentCommentUnitOfWork } from '../ports/incident-comment.unit-of-work.js';
import { createAddComment } from './add-comment.js';
import { createDeleteComment } from './delete-comment.js';

const incident: Incident = {
  id: 'incident-1',
  version: 1,
  organizationId: 'organization-1',
  title: 'API unavailable',
  description: 'Public requests are failing.',
  severity: 'critical',
  status: 'open',
  affectedService: 'api',
  assigneeId: null,
  createdBy: 'user-1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  archivedAt: null,
};

const addSetup = (options: { incident?: Incident | null; activeMembers?: string[] } = {}) => {
  const builtEvents: unknown[] = [];
  const unitOfWork: IncidentCommentUnitOfWork = {
    commitComment: vi.fn(async (input) => {
      const created: IncidentComment = {
        ...input.comment,
        id: 'comment-1',
        deletedAt: null,
        createdAt: new Date('2026-01-02T00:00:00Z'),
      };
      builtEvents.push(input.buildEvent(created));
      return created;
    }),
  };

  const addComment = createAddComment({
    incidentRepository: {
      findById: vi.fn().mockResolvedValue(options.incident === undefined ? incident : options.incident),
    } satisfies IncidentRepository,
    memberDirectory: {
      isActiveMember: vi.fn(),
      filterActiveMembers: vi.fn().mockResolvedValue(options.activeMembers ?? []),
    },
    unitOfWork,
    clock: { now: () => new Date('2026-01-02T00:00:00Z') },
    ids: { next: () => 'event-1' },
  });

  return { addComment, unitOfWork, builtEvents };
};

const command = {
  incidentId: 'incident-1',
  organizationId: 'organization-1',
  actorId: 'user-1',
  actorRole: 'responder' as const,
  body: 'Mitigation attempt failed, escalating.',
  mentions: [] as string[],
};

describe('add comment command', () => {
  it('commits the comment atomically with its comment-added event', async () => {
    const { addComment, builtEvents } = addSetup();

    const comment = await addComment(command);

    expect(comment.id).toBe('comment-1');
    expect(builtEvents).toEqual([
      expect.objectContaining({
        type: 'incident.comment-added',
        schemaVersion: 1,
        data: expect.objectContaining({ commentId: 'comment-1', mentions: [] }),
      }),
    ]);
  });

  it('accepts mentions only when every one is an active member (deduped)', async () => {
    const { addComment, builtEvents } = addSetup({ activeMembers: ['user-2'] });

    await addComment({ ...command, mentions: ['user-2', 'user-2'] });
    expect(builtEvents[0]).toMatchObject({ data: { mentions: ['user-2'] } });

    const failing = addSetup({ activeMembers: ['user-2'] });
    await expect(
      failing.addComment({ ...command, mentions: ['user-2', 'user-gone'] }),
    ).rejects.toMatchObject({ code: 'INCIDENT_MENTION_INVALID' });
    expect(failing.unitOfWork.commitComment).not.toHaveBeenCalled();
  });

  it('refuses viewers, archived incidents, and missing incidents', async () => {
    const { addComment } = addSetup();
    await expect(addComment({ ...command, actorRole: 'viewer' })).rejects.toMatchObject({
      code: 'INCIDENT_ACTION_FORBIDDEN',
    });

    const archived = addSetup({
      incident: { ...incident, archivedAt: new Date('2026-01-01T12:00:00Z') },
    });
    await expect(archived.addComment(command)).rejects.toMatchObject({
      name: 'ArchivedIncidentError',
    });

    const missing = addSetup({ incident: null });
    await expect(missing.addComment(command)).rejects.toMatchObject({
      code: 'INCIDENT_NOT_FOUND',
    });
  });
});

const deleteSetup = (comment: IncidentComment | null) => {
  const comments: IncidentCommentRepository = {
    listForIncident: vi.fn(),
    findById: vi.fn().mockResolvedValue(comment),
    tombstone: vi.fn().mockResolvedValue(true),
  };
  const deleteComment = createDeleteComment({
    comments,
    clock: { now: () => new Date('2026-01-03T00:00:00Z') },
  });
  return { deleteComment, comments };
};

const storedComment: IncidentComment = {
  id: 'comment-1',
  incidentId: 'incident-1',
  organizationId: 'organization-1',
  authorId: 'user-author',
  body: 'Original words.',
  mentions: [],
  deletedAt: null,
  createdAt: new Date('2026-01-02T00:00:00Z'),
};

describe('delete comment command', () => {
  it('lets the author and admins tombstone; nobody else', async () => {
    const asAuthor = deleteSetup(storedComment);
    await asAuthor.deleteComment({
      commentId: 'comment-1',
      organizationId: 'organization-1',
      actorId: 'user-author',
      actorRole: 'responder',
    });
    expect(asAuthor.comments.tombstone).toHaveBeenCalled();

    const asAdmin = deleteSetup(storedComment);
    await asAdmin.deleteComment({
      commentId: 'comment-1',
      organizationId: 'organization-1',
      actorId: 'user-admin',
      actorRole: 'organization_admin',
    });
    expect(asAdmin.comments.tombstone).toHaveBeenCalled();

    const asOther = deleteSetup(storedComment);
    await expect(
      asOther.deleteComment({
        commentId: 'comment-1',
        organizationId: 'organization-1',
        actorId: 'user-other',
        actorRole: 'incident_manager',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_ACTION_FORBIDDEN' });
  });

  it('treats missing and already-deleted comments as not found', async () => {
    const missing = deleteSetup(null);
    await expect(
      missing.deleteComment({
        commentId: 'ghost',
        organizationId: 'organization-1',
        actorId: 'user-author',
        actorRole: 'responder',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_COMMENT_NOT_FOUND' });

    const tombstoned = deleteSetup({
      ...storedComment,
      deletedAt: new Date('2026-01-02T12:00:00Z'),
    });
    await expect(
      tombstoned.deleteComment({
        commentId: 'comment-1',
        organizationId: 'organization-1',
        actorId: 'user-author',
        actorRole: 'responder',
      }),
    ).rejects.toMatchObject({ code: 'INCIDENT_COMMENT_NOT_FOUND' });
  });
});
