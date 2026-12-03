import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runRender } from '../src/cli/render.ts';
import { emptyKnown, recordSeen, writeKnown } from '../src/known.ts';
import type { CandidatesFile, KnownStore } from '../src/types.ts';

const NOW = new Date('2026-12-03T00:00:00Z');

async function setup(): Promise<{ root: string; out: string }> {
  const root = await mkdtemp(join(tmpdir(), 'tech-digest-render-'));
  const out = join(root, 'out', '2026-12-03');
  await mkdir(out, { recursive: true });
  const file: CandidatesFile = {
    date: '2026-12-03', generatedAt: NOW.toISOString(), sourceCount: 1, failures: [], stale: [],
    candidates: [{ id: 'c1', title: 'T', url: 'https://example.com/a/', sourceId: 's', sourceName: 'S', category: 'official', publishedAt: null, popularity: null, alwaysInclude: false }],
  };
  await writeFile(join(out, 'candidates.json'), JSON.stringify(file));
  const known = emptyKnown();
  recordSeen(known, ['https://example.com/a'], NOW);
  await writeKnown(join(root, 'state', 'known.json'), known);
  return { root, out };
}

const readKnownFile = async (root: string) => JSON.parse(await readFile(join(root, 'state', 'known.json'), 'utf8')) as KnownStore;

test('runRender は不正な selection.json では何も書かず shownOn も記録しない', async () => {
  const { root, out } = await setup();
  await writeFile(join(out, 'selection.json'), JSON.stringify({ sections: [{ heading: 'A', ids: ['c9'] }] }));
  const r = await runRender({ root, now: NOW, date: '2026-12-03' });
  assert.equal(r.ok, false);
  assert.equal((await readKnownFile(root)).entries['https://example.com/a'].shownOn, null);
  await assert.rejects(access(join(out, 'body.html')));
});

test('runRender は selection.json がなければエラーを返す', async () => {
  const { root } = await setup();
  const r = await runRender({ root, now: NOW, date: '2026-12-03' });
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.errors.join('\n'), /selection\.json/);
});

test('runRender は成功したら 3 ファイルを書き、選んだ URL の shownOn を記録する', async () => {
  const { root, out } = await setup();
  await writeFile(join(out, 'selection.json'), JSON.stringify({ sections: [{ heading: 'A', ids: ['c1'] }] }));
  const r = await runRender({ root, now: NOW, date: '2026-12-03' });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.subject, '技術記事ダイジェスト 2026-12-03（1件）');
  assert.equal(r.count, 1);
  assert.equal(await readFile(r.subjectTxt, 'utf8'), '技術記事ダイジェスト 2026-12-03（1件）\n');
  assert.ok((await readFile(r.bodyHtml, 'utf8')).includes('https://example.com/a/'));
  assert.ok((await readFile(r.bodyTxt, 'utf8')).includes('https://example.com/a/'));
  assert.equal((await readKnownFile(root)).entries['https://example.com/a'].shownOn, '2026-12-03');
});
