import { z } from 'zod';

export const incidentSeverities = ['low', 'medium', 'high', 'critical'] as const;
export type IncidentSeverity = (typeof incidentSeverities)[number];

export const incidentStatuses = ['open', 'investigating', 'mitigated', 'resolved'] as const;
export type IncidentStatus = (typeof incidentStatuses)[number];

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid object id.');

/**
 * Response contracts are zod schemas, not just types: the API types its
 * responses against the inferred types (drift breaks its build) and the web
 * app parses responses at its api/ boundary (drift fails at the seam, not
 * deep inside the UI).
 */
export const incidentSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  severity: z.enum(incidentSeverities),
  status: z.enum(incidentStatuses),
  affectedService: z.string(),
  assigneeId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IncidentSummary = z.infer<typeof incidentSummarySchema>;

export const incidentDetailSchema = incidentSummarySchema.extend({
  createdBy: z.string(),
  version: z.number().int().nonnegative(),
  archivedAt: z.string().nullable(),
});
export type IncidentDetail = z.infer<typeof incidentDetailSchema>;

export const paginationSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalItems: z.number().int().min(0),
  totalPages: z.number().int().min(0),
  /** Opaque seek cursor for the next page; null at the end of the list. */
  nextCursor: z.string().nullable(),
});

export const paginatedResponseSchema = <TItem extends z.ZodType>(item: TItem) =>
  z.object({
    items: z.array(item),
    pagination: paginationSchema,
  });

export interface PaginatedResponse<T> {
  items: T[];
  pagination: z.infer<typeof paginationSchema>;
}

export const reportIncidentRequestSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(10_000),
  severity: z.enum(incidentSeverities),
  affectedService: z.string().trim().min(1).max(120),
  assigneeId: objectIdSchema.nullish(),
});
export type ReportIncidentRequest = z.infer<typeof reportIncidentRequestSchema>;

export const changeIncidentStatusRequestSchema = z.object({
  status: z.enum(incidentStatuses),
});
export type ChangeIncidentStatusRequest = z.infer<typeof changeIncidentStatusRequestSchema>;

export const assignIncidentRequestSchema = z.object({
  /** null clears the assignment. */
  assigneeId: objectIdSchema.nullable(),
});
export type AssignIncidentRequest = z.infer<typeof assignIncidentRequestSchema>;

export const addCommentRequestSchema = z.object({
  body: z.string().trim().min(1).max(5_000),
  /** User ids picked through the mention autocomplete; validated server-side. */
  mentions: z.array(objectIdSchema).max(20).default([]),
});
export type AddCommentRequest = z.infer<typeof addCommentRequestSchema>;

export const incidentCommentSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  /** Empty when the comment was deleted; the thread keeps a tombstone. */
  body: z.string(),
  mentions: z.array(z.string()),
  deleted: z.boolean(),
  createdAt: z.string(),
});
export type IncidentComment = z.infer<typeof incidentCommentSchema>;

export const incidentCommentsResponseSchema = z.object({
  items: z.array(incidentCommentSchema),
});
export type IncidentCommentsResponse = z.infer<typeof incidentCommentsResponseSchema>;

export const incidentAuditEntrySchema = z.object({
  id: z.string(),
  eventId: z.string(),
  eventType: z.string(),
  actorId: z.string(),
  /** Event-shaped facts; the shape depends on eventType. */
  details: z.record(z.string(), z.unknown()),
  occurredAt: z.string(),
});
export type IncidentAuditEntry = z.infer<typeof incidentAuditEntrySchema>;

export const incidentAuditResponseSchema = z.object({
  items: z.array(incidentAuditEntrySchema),
});
export type IncidentAuditResponse = z.infer<typeof incidentAuditResponseSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
