import type { IncidentListSort } from './incident-query.repository.js';

export interface IncidentCursor {
  /** ISO timestamp of the sort key (updatedAt or createdAt, per sort mode). */
  sortValue: string;
  id: string;
}

/**
 * Opaque seek cursor for the list query: encodes the last item's sort key
 * pair so the next page continues after it without skip/limit. The sort
 * mode is baked in so a cursor cannot be replayed against a different sort.
 */
export const encodeIncidentCursor = (
  sort: IncidentListSort,
  cursor: IncidentCursor,
): string =>
  Buffer.from(JSON.stringify({ s: sort, v: cursor.sortValue, i: cursor.id }), 'utf8').toString(
    'base64url',
  );

export const decodeIncidentCursor = (
  sort: IncidentListSort,
  encoded: string,
): IncidentCursor | null => {
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      s?: unknown;
      v?: unknown;
      i?: unknown;
    };
    if (parsed.s !== sort || typeof parsed.v !== 'string' || typeof parsed.i !== 'string') {
      return null;
    }
    if (Number.isNaN(Date.parse(parsed.v))) return null;
    return { sortValue: parsed.v, id: parsed.i };
  } catch {
    return null;
  }
};
