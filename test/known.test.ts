import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyKnown, markShown, pruneKnown, readKnown, recordSeen, writeKnown } from '../src/known.ts';

const tmp = () => mkdtemp(join(tmpdir(), 'tech-digest-known-'));

test('recordSeen は初めての URL に firstSeen を付け、既知の URL は lastSeen だけ更新する', () => {
  const s = emptyKnown();
  recordSeen(s, ['https://a.example/1'], new Date('2026-12-01T00:00:00Z'));
  recordSeen(s, ['https://a.example/1'], new Date('2026-12-03T00:00:00Z'));
  assert.deepEqual(s.entries['https://a.example/1'], {
    firstSeen: '2026-12-01T00:00:00.000Z',
    lastSeen: '2026-12-03T00:00:00.000Z',
    shownOn: null,
  });
});

test('pruneKnown は lastSeen が 30 日より前の記録だけ消す（firstSeen が古くても、今も見えている記事は残す）', () => {
  const s = emptyKnown();
  s.entries['https://a.example/still'] = { firstSeen: '2026-10-04T00:00:00.000Z', lastSeen: '2026-12-02T00:00:00.000Z', shownOn: null };
  s.entries['https://a.example/gone'] = { firstSeen: '2026-10-04T00:00:00.000Z', lastSeen: '2026-11-02T00:00:00.000Z', shownOn: '2026-10-05' };
  pruneKnown(s, new Date('2026-12-03T00:00:00Z'));
  assert.deepEqual(Object.keys(s.entries), ['https://a.example/still']);
});

test('markShown は shownOn を設定し、未知の URL なら記録を作る', () => {
  const s = emptyKnown();
  recordSeen(s, ['https://a.example/1'], new Date('2026-12-03T00:00:00Z'));
  markShown(s, ['https://a.example/1', 'https://a.example/2'], '2026-12-03', new Date('2026-12-03T01:00:00Z'));
  assert.equal(s.entries['https://a.example/1'].shownOn, '2026-12-03');
  assert.equal(s.entries['https://a.example/1'].firstSeen, '2026-12-03T00:00:00.000Z');
  assert.equal(s.entries['https://a.example/2'].shownOn, '2026-12-03');
});

test('readKnown はファイルがなければ空を返し、warning は null', async () => {
  const dir = await tmp();
  const { store, warning } = await readKnown(join(dir, 'state', 'known.json'));
  assert.deepEqual(store, emptyKnown());
  assert.equal(warning, null);
});

test('readKnown は壊れた JSON を known.json.broken-<時刻> に退避して空で続け、warning を返す', async () => {
  const dir = await tmp();
  const path = join(dir, 'known.json');
  await writeFile(path, '{not json');
  const { store, warning } = await readKnown(path);
  assert.deepEqual(store, emptyKnown());
  assert.match(warning ?? '', /known\.json/);
  const files = await readdir(dir);
  assert.ok(files.some((f) => f.startsWith('known.json.broken-')), files.join(','));
  assert.ok(!files.includes('known.json'));
});

test('writeKnown は親フォルダがなければ作り、readKnown で同じ内容が返る', async () => {
  const dir = await tmp();
  const path = join(dir, 'state', 'known.json');
  const s = emptyKnown();
  recordSeen(s, ['https://a.example/1'], new Date('2026-12-03T00:00:00Z'));
  await writeKnown(path, s);
  assert.deepEqual((await readKnown(path)).store, s);
  const files = await readdir(join(dir, 'state'));
  assert.deepEqual(files, ['known.json']);
  JSON.parse(await readFile(path, 'utf8'));
});
