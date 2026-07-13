import { describe, expect, it, vi } from 'vitest';
import { encodeIncidentCursor } from './incident-cursor.js';
import type { IncidentQueryRepository } from './incident-query.repository.js';
import { createListIncidents, InvalidIncidentQueryError } from './list-incidents.js';

describe('list incidents query', () => {
  it('applies the default sort and calculates pagination', async () => {
    const list = vi.fn<IncidentQueryRepository['list']>().mockResolvedValue({
      items: [],
      totalItems: 21,
      nextCursor: null,
    });
    const listIncidents = createListIncidents({ list });

    const result = await listIncidents({
      organizationId: 'organization-1',
      page: 1,
      pageSize: 20,
    });

    expect(list).toHaveBeenCalledWith({
      organizationId: 'organization-1',
      page: 1,
      pageSize: 20,
      sort: 'recently_updated',
      cursor: undefined,
    });
    expect(result.pagination).toEqual({
      page: 1,
      pageSize: 20,
      totalItems: 21,
      totalPages: 2,
      nextCursor: null,
    });
  });

  it('rejects page sizes above the application limit', async () => {
    const listIncidents = createListIncidents({ list: vi.fn() });

    await expect(
      listIncidents({ organizationId: 'organization-1', page: 1, pageSize: 101 }),
    ).rejects.toBeInstanceOf(InvalidIncidentQueryError);
  });

  it('decodes an incoming cursor and encodes the next one', async () => {
    const repoCursor = { sortValue: '2026-01-02T00:00:00.000Z', id: '64b000000000000000000102' };
    const list = vi.fn<IncidentQueryRepository['list']>().mockResolvedValue({
      items: [],
      totalItems: 40,
      nextCursor: repoCursor,
    });
    const listIncidents = createListIncidents({ list });

    const incoming = { sortValue: '2026-01-03T00:00:00.000Z', id: '64b000000000000000000101' };
    const result = await listIncidents({
      organizationId: 'organization-1',
      page: 1,
      pageSize: 20,
      cursor: encodeIncidentCursor('recently_updated', incoming),
    });

    expect(list).toHaveBeenCalledWith(expect.objectContaining({ cursor: incoming }));
    expect(result.pagination.nextCursor).toBe(
      encodeIncidentCursor('recently_updated', repoCursor),
    );
  });

  it('rejects cursors that do not match the sort order', async () => {
    const listIncidents = createListIncidents({ list: vi.fn() });

    await expect(
      listIncidents({
        organizationId: 'organization-1',
        page: 1,
        pageSize: 20,
        sort: 'newest_created',
        cursor: encodeIncidentCursor('recently_updated', {
          sortValue: '2026-01-03T00:00:00.000Z',
          id: '64b000000000000000000101',
        }),
      }),
    ).rejects.toBeInstanceOf(InvalidIncidentQueryError);
  });
});
