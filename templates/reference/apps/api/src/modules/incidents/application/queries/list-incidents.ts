import {
  decodeIncidentCursor,
  encodeIncidentCursor,
} from './incident-cursor.js';
import type {
  IncidentListSort,
  IncidentQueryRepository,
  ListIncidentsCriteria,
} from './incident-query.repository.js';

export type ListIncidentsQuery = Omit<ListIncidentsCriteria, 'sort' | 'cursor'> & {
  sort?: IncidentListSort;
  /** Opaque cursor from a previous response; overrides page when present. */
  cursor?: string;
};

export class InvalidIncidentQueryError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'InvalidIncidentQueryError';
  }
}

export const createListIncidents =
  (incidentQueries: IncidentQueryRepository) => async (query: ListIncidentsQuery) => {
    if (!Number.isInteger(query.page) || query.page < 1) {
      throw new InvalidIncidentQueryError('Page must be a positive integer.');
    }
    if (!Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 100) {
      throw new InvalidIncidentQueryError('Page size must be an integer between 1 and 100.');
    }

    const sort = query.sort ?? 'recently_updated';
    const cursor =
      query.cursor === undefined ? undefined : decodeIncidentCursor(sort, query.cursor);
    if (cursor === null) {
      throw new InvalidIncidentQueryError('The cursor is invalid for this sort order.');
    }

    const criteria: ListIncidentsCriteria = {
      ...query,
      sort,
      cursor,
    };
    const result = await incidentQueries.list(criteria);

    return {
      items: result.items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems: result.totalItems,
        totalPages: Math.ceil(result.totalItems / query.pageSize),
        nextCursor: result.nextCursor
          ? encodeIncidentCursor(sort, result.nextCursor)
          : null,
      },
    };
  };

export type ListIncidents = ReturnType<typeof createListIncidents>;
