import { z } from 'zod';
import {
  addCommentRequestSchema,
  assignIncidentRequestSchema,
  changeIncidentStatusRequestSchema,
  incidentSeverities,
  incidentStatuses,
  objectIdSchema,
  reportIncidentRequestSchema,
} from '@incidentflow/contracts';

export const listIncidentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(incidentStatuses).optional(),
  severity: z.enum(incidentSeverities).optional(),
  assigneeId: z.union([objectIdSchema, z.literal('unassigned')]).optional(),
  sort: z.enum(['recently_updated', 'newest_created']).default('recently_updated'),
  cursor: z.string().min(1).max(512).optional(),
});

export const reportIncidentBodySchema = reportIncidentRequestSchema;
export const changeIncidentStatusBodySchema = changeIncidentStatusRequestSchema;
export const assignIncidentBodySchema = assignIncidentRequestSchema;
export const addCommentBodySchema = addCommentRequestSchema;
