import { describe, expect, it } from 'vitest';
import { decodeIncidentCursor, encodeIncidentCursor } from './incident-cursor.js';

const cursor = { sortValue: '2026-01-01T00:00:00.000Z', id: '64b000000000000000000101' };

describe('incident cursor codec', () => {
  it('round-trips a cursor for the same sort order', () => {
    const encoded = encodeIncidentCursor('recently_updated', cursor);

    expect(decodeIncidentCursor('recently_updated', encoded)).toEqual(cursor);
  });

  it('refuses a cursor replayed against a different sort order', () => {
    const encoded = encodeIncidentCursor('recently_updated', cursor);

    expect(decodeIncidentCursor('newest_created', encoded)).toBeNull();
  });

  it('refuses garbage and structurally wrong cursors', () => {
    expect(decodeIncidentCursor('recently_updated', 'not-base64-json')).toBeNull();
    expect(
      decodeIncidentCursor(
        'recently_updated',
        Buffer.from(JSON.stringify({ s: 'recently_updated', v: 'not-a-date', i: 'x' })).toString(
          'base64url',
        ),
      ),
    ).toBeNull();
  });
});
