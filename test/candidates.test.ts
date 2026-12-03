import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCandidates } from '../src/candidates.ts';
import { emptyKnown } from '../src/known.ts';
import { hoursAgo, item, makeSource, NOW, ok, TODAY } from './helpers.ts';

const titles = (r: ReturnType<typeof buildCandidates>) => r.candidates.map((c) => c.title);

test('published の情報源は公開から 48 時間以内だけ残す', () => {
  const r = buildCandidates([ok(makeSource(), [item('new', 'https://a.example/1', hoursAgo(47)), item('old', 'https://a.example/2', hoursAgo(49))])], emptyKnown(), NOW, TODAY);
  assert.deepEqual(titles(r), ['new']);
});

test('公開日時のない項目は firstSeen で判定し、記録がなければ新着とみなす', () => {
  const known = emptyKnown();
  known.entries['https://a.example/2'] = { firstSeen: hoursAgo(72), lastSeen: hoursAgo(0), shownOn: null };
  const r = buildCandidates([ok(makeSource(), [item('unknown', 'https://a.example/1', null), item('seen3days', 'https://a.example/2', null)])], known, NOW, TODAY);
  assert.deepEqual(titles(r), ['unknown']);
});

test('first_seen の情報源は公開から 3 日経っていても初めて見たのが今日なら残し、公開から 8 日なら捨てる', () => {
  const src = makeSource({ freshness: 'first_seen' });
  const known = emptyKnown();
  known.entries['https://a.example/3'] = { firstSeen: hoursAgo(50), lastSeen: hoursAgo(0), shownOn: null };
  const r = buildCandidates(
    [ok(src, [item('3days', 'https://a.example/1', hoursAgo(72)), item('8days', 'https://a.example/2', hoursAgo(8 * 24)), item('seen50h', 'https://a.example/3', hoursAgo(60))])],
    known,
    NOW,
    TODAY,
  );
  assert.deepEqual(titles(r), ['3days']);
});

test('以前の日に載せた記事は捨て、今日載せた記事は残す', () => {
  const known = emptyKnown();
  known.entries['https://a.example/1'] = { firstSeen: hoursAgo(30), lastSeen: hoursAgo(0), shownOn: '2026-12-02' };
  known.entries['https://a.example/2'] = { firstSeen: hoursAgo(1), lastSeen: hoursAgo(0), shownOn: '2026-12-03' };
  const r = buildCandidates([ok(makeSource(), [item('yesterday', 'https://a.example/1/', hoursAgo(30)), item('today', 'https://a.example/2', hoursAgo(1))])], known, NOW, TODAY);
  assert.deepEqual(titles(r), ['today']);
});

test('include_title と exclude_title を適用する', () => {
  const src = makeSource({ includeTitle: /claude|rails/i, excludeTitle: /alpha/i });
  const r = buildCandidates(
    [ok(src, [item('Claude tips', 'https://a.example/1', hoursAgo(1)), item('AWS news', 'https://a.example/2', hoursAgo(1)), item('Rails alpha', 'https://a.example/3', hoursAgo(1))])],
    emptyKnown(),
    NOW,
    TODAY,
  );
  assert.deepEqual(titles(r), ['Claude tips']);
});

test('同じ記事は 1 つにまとめ、人気度のある項目を優先する', () => {
  const zenn = makeSource({ id: 'zenn', name: 'Zenn' });
  const hatena = makeSource({ id: 'hatena', name: 'はてブ' });
  const r = buildCandidates(
    [ok(zenn, [item('記事', 'https://zenn.dev/u/articles/x', hoursAgo(1))]), ok(hatena, [item('記事 - はてブ', 'https://zenn.dev/u/articles/x/', hoursAgo(1), { kind: 'hatena', value: 120 })])],
    emptyKnown(),
    NOW,
    TODAY,
  );
  assert.equal(r.candidates.length, 1);
  assert.equal(r.candidates[0].sourceId, 'hatena');
});

test('同じ記事は always_include の情報源を人気度より優先する', () => {
  const official = makeSource({ id: 'official', alwaysInclude: true, category: 'official' });
  const hn = makeSource({ id: 'hn' });
  const r = buildCandidates(
    [ok(hn, [item('Release', 'https://x.example/r', hoursAgo(1), { kind: 'hn', value: 500 })]), ok(official, [item('Release', 'https://x.example/r', hoursAgo(1))])],
    emptyKnown(),
    NOW,
    TODAY,
  );
  assert.equal(r.candidates.length, 1);
  assert.equal(r.candidates[0].sourceId, 'official');
  assert.equal(r.candidates[0].alwaysInclude, true);
});

test('cap を超えたら always_include を残し、人気度の高い順に切る', () => {
  const official = makeSource({ id: 'official', alwaysInclude: true });
  const pop = makeSource({ id: 'pop' });
  const r = buildCandidates(
    [
      ok(pop, [
        item('p10', 'https://p.example/10', hoursAgo(1), { kind: 'hatena', value: 10 }),
        item('none', 'https://p.example/0', hoursAgo(1)),
        item('p99', 'https://p.example/99', hoursAgo(2), { kind: 'hatena', value: 99 }),
      ]),
      ok(official, [item('release', 'https://o.example/1', hoursAgo(3))]),
    ],
    emptyKnown(),
    NOW,
    TODAY,
    { cap: 3 },
  );
  assert.deepEqual(titles(r), ['release', 'p99', 'p10']);
});

test('取得に失敗した情報源は failures に入る', () => {
  const r = buildCandidates([{ source: makeSource({ id: 'bad', name: 'Bad' }), ok: false, error: 'HTTP 404' }], emptyKnown(), NOW, TODAY);
  assert.deepEqual(r.failures, [{ sourceId: 'bad', sourceName: 'Bad', error: 'HTTP 404' }]);
  assert.deepEqual(r.candidates, []);
});

test('最新の記事が stale_days より古い情報源は stale に入る。日時のある項目がなければ入らない', () => {
  const stale = makeSource({ id: 'stale', name: 'Stale', staleDays: 30 });
  const fresh = makeSource({ id: 'fresh', staleDays: 30 });
  const undated = makeSource({ id: 'undated', staleDays: 30 });
  const r = buildCandidates(
    [
      ok(stale, [item('a', 'https://s.example/1', hoursAgo(31 * 24)), item('b', 'https://s.example/2', hoursAgo(40 * 24))]),
      ok(fresh, [item('c', 'https://f.example/1', hoursAgo(29 * 24))]),
      ok(undated, [item('d', 'https://u.example/1', null)]),
    ],
    emptyKnown(),
    NOW,
    TODAY,
  );
  assert.deepEqual(r.stale, [{ sourceId: 'stale', sourceName: 'Stale', latestPublishedAt: hoursAgo(31 * 24) }]);
});

test('id は c1 から順に振られ、候補は情報源の情報を持つ', () => {
  const src = makeSource({ id: 'z', name: 'Zenn', category: 'aggregator_jp' });
  const r = buildCandidates([ok(src, [item('a', 'https://a.example/1', hoursAgo(1)), item('b', 'https://a.example/2', hoursAgo(1), { kind: 'zenn', value: 5 })])], emptyKnown(), NOW, TODAY);
  assert.deepEqual(r.candidates.map((c) => c.id), ['c1', 'c2']);
  assert.deepEqual(r.candidates[1], {
    id: 'c2', title: 'b', url: 'https://a.example/2', sourceId: 'z', sourceName: 'Zenn', category: 'aggregator_jp',
    publishedAt: hoursAgo(1), popularity: { kind: 'zenn', value: 5 }, alwaysInclude: false,
  });
});
