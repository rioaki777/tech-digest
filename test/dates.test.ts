import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDate, localDate } from '../src/dates.ts';

test('parseDate は RFC 822 と ISO 8601 を ISO にし、読めなければ null', () => {
  assert.equal(parseDate('Wed, 02 Dec 2026 10:00:00 +0900'), '2026-12-02T01:00:00.000Z');
  assert.equal(parseDate('2026-12-02T01:00:00Z'), '2026-12-02T01:00:00.000Z');
  assert.equal(parseDate('昨日'), null);
  assert.equal(parseDate(undefined), null);
});

test('localDate はローカル時刻の YYYY-MM-DD を返す', () => {
  assert.equal(localDate(new Date(2026, 11, 3, 6, 0)), '2026-12-03');
});
