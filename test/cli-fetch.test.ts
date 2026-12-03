import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runFetch } from '../src/cli/fetch.ts';
import type { FetchImpl } from '../src/http.ts';
import type { CandidatesFile, KnownStore } from '../src/types.ts';

const SOURCES = `
- {id: good, name: Good, type: feed, url: "https://good.example/feed", category: official}
- {id: bad, name: Bad, type: feed, url: "https://bad.example/feed", category: blog_en}
`;
const RSS = `<rss><channel><item><title>A &amp; B</title><link>https://good.example/a</link><pubDate>Wed, 02 Dec 2026 20:00:00 +0000</pubDate></item></channel></rss>`;

const fakeFetch: FetchImpl = (async (url: string | URL | Request) =>
  String(url).startsWith('https://good.example') ? new Response(RSS) : new Response('oops', { status: 500 })) as FetchImpl;

async function setup(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'tech-digest-fetch-'));
  await mkdir(join(root, 'config'));
  await writeFile(join(root, 'config', 'sources.yaml'), SOURCES);
  return root;
}

test('runFetch は candidates.json と candidates.txt と state/known.json を書く', async () => {
  const root = await setup();
  const now = new Date('2026-12-03T00:00:00Z');
  const summary = await runFetch({ root, now, date: '2026-12-03', fetchImpl: fakeFetch });

  assert.equal(summary.candidateCount, 1);
  assert.equal(summary.failureCount, 1);
  assert.equal(summary.candidatesJson, join(root, 'out', '2026-12-03', 'candidates.json'));
  assert.equal(summary.selectionJson, join(root, 'out', '2026-12-03', 'selection.json'));

  const file = JSON.parse(await readFile(summary.candidatesJson, 'utf8')) as CandidatesFile;
  assert.equal(file.date, '2026-12-03');
  assert.equal(file.sourceCount, 2);
  assert.equal(file.candidates[0].title, 'A & B');
  assert.deepEqual(file.failures, [{ sourceId: 'bad', sourceName: 'Bad', error: 'HTTP 500' }]);

  assert.match(await readFile(summary.candidatesTxt, 'utf8'), /^c1\t\[official\] Good\tA & B\t$/m);

  const known = JSON.parse(await readFile(join(root, 'state', 'known.json'), 'utf8')) as KnownStore;
  assert.equal(known.entries['https://good.example/a'].firstSeen, now.toISOString());
});

test('runFetch を同じ日に 2 回実行しても firstSeen は変わらない', async () => {
  const root = await setup();
  await runFetch({ root, now: new Date('2026-12-03T00:00:00Z'), date: '2026-12-03', fetchImpl: fakeFetch });
  await runFetch({ root, now: new Date('2026-12-03T01:00:00Z'), date: '2026-12-03', fetchImpl: fakeFetch });
  const known = JSON.parse(await readFile(join(root, 'state', 'known.json'), 'utf8')) as KnownStore;
  assert.deepEqual(known.entries['https://good.example/a'], {
    firstSeen: '2026-12-03T00:00:00.000Z',
    lastSeen: '2026-12-03T01:00:00.000Z',
    shownOn: null,
  });
});

test('runFetch は enabled: false の情報源を取得しない', async () => {
  const root = await setup();
  await writeFile(join(root, 'config', 'sources.yaml'), SOURCES.replace('category: blog_en}', 'category: blog_en, enabled: false}'));
  const summary = await runFetch({ root, now: new Date('2026-12-03T00:00:00Z'), date: '2026-12-03', fetchImpl: fakeFetch });
  assert.equal(summary.failureCount, 0);
});
