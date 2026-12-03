import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDigest, validateSelection } from '../src/render.ts';
import type { Section } from '../src/render.ts';
import type { Candidate, CandidatesFile } from '../src/types.ts';

function cand(id: string, overrides: Partial<Candidate> = {}): Candidate {
  return {
    id, title: `title ${id}`, url: `https://example.com/${id}`, sourceId: 's', sourceName: 'Zenn', category: 'aggregator_jp',
    publishedAt: null, popularity: null, alwaysInclude: false, ...overrides,
  };
}

function fileWith(candidates: Candidate[], extra: Partial<CandidatesFile> = {}): CandidatesFile {
  return { date: '2026-12-03', generatedAt: '2026-12-03T00:00:00.000Z', sourceCount: 10, candidates, failures: [], stale: [], ...extra };
}

const okSections = (r: ReturnType<typeof validateSelection>): Section[] => {
  assert.equal(r.ok, true, r.ok ? '' : r.errors.join('\n'));
  return r.ok ? r.sections : [];
};

test('validateSelection は見出しごとに候補を引く', () => {
  const file = fileWith([cand('c1'), cand('c2')]);
  const sections = okSections(validateSelection({ sections: [{ heading: 'A', ids: ['c2', 'c1'] }] }, file));
  assert.deepEqual(sections.map((s) => [s.heading, s.items.map((c) => c.id)]), [['A', ['c2', 'c1']]]);
});

test('validateSelection は存在しない id と重複 id をエラーにする', () => {
  const file = fileWith([cand('c1')]);
  const r = validateSelection({ sections: [{ heading: 'A', ids: ['c1', 'c99'] }, { heading: 'B', ids: ['c1'] }] }, file);
  assert.equal(r.ok, false);
  const msg = r.ok ? '' : r.errors.join('\n');
  assert.match(msg, /c99/);
  assert.match(msg, /c1.*2 回/);
});

test('validateSelection は形の違う selection をエラーにする', () => {
  const file = fileWith([cand('c1')]);
  for (const bad of [null, {}, { sections: 'x' }, { sections: [{ heading: '', ids: ['c1'] }] }, { sections: [{ heading: 'A', ids: [1] }] }]) {
    assert.equal(validateSelection(bad, file).ok, false, JSON.stringify(bad));
  }
});

test('validateSelection は選ばれていない always_include の候補をエラーにする', () => {
  const file = fileWith([cand('c1', { alwaysInclude: true, title: 'v2.1.0' }), cand('c2')]);
  const r = validateSelection({ sections: [{ heading: 'A', ids: ['c2'] }] }, file);
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.errors.join('\n'), /c1.*v2\.1\.0/);
});

test('validateSelection は always_include 以外が 41 件ならエラー、40 件なら成功', () => {
  const many = Array.from({ length: 41 }, (_, i) => cand(`c${i + 2}`));
  const file = fileWith([cand('c1', { alwaysInclude: true }), ...many]);
  const ids = (n: number) => ['c1', ...many.slice(0, n).map((c) => c.id)];
  assert.equal(validateSelection({ sections: [{ heading: 'A', ids: ids(41) }] }, file).ok, false);
  assert.equal(validateSelection({ sections: [{ heading: 'A', ids: ids(40) }] }, file).ok, true);
});

test('validateSelection は ids が空の見出しを外す', () => {
  const file = fileWith([cand('c1')]);
  const sections = okSections(validateSelection({ sections: [{ heading: 'A', ids: [] }, { heading: 'B', ids: ['c1'] }] }, file));
  assert.deepEqual(sections.map((s) => s.heading), ['B']);
});

test('renderDigest の件名は日付と件数を含む', () => {
  const file = fileWith([cand('c1'), cand('c2'), cand('c3')]);
  const sections = okSections(validateSelection({ sections: [{ heading: 'A', ids: ['c1', 'c2'] }, { heading: 'B', ids: ['c3'] }] }, file));
  assert.equal(renderDigest(file, sections).subject, '技術記事ダイジェスト 2026-12-03（3件）');
});

test('renderDigest はタイトルと URL を HTML エスケープし、<style> を使わない', () => {
  const file = fileWith([cand('c1', { title: 'A & B <script>', url: 'https://example.com/?a=1&b="2"' })]);
  const { html } = renderDigest(file, okSections(validateSelection({ sections: [{ heading: 'H', ids: ['c1'] }] }, file)));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('A &amp; B &lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('href="https://example.com/?a=1&amp;b=&quot;2&quot;"'));
  assert.ok(!html.includes('<style'));
});

test('renderDigest は見出し、情報源名、人気度を HTML とテキストに出す', () => {
  const file = fileWith([cand('c1', { title: 'Rails 8.1', sourceName: 'はてブ', popularity: { kind: 'hatena', value: 120 } }), cand('c2', { title: 'v2.1.0', sourceName: 'Claude Code releases' })]);
  const { html, text } = renderDigest(file, okSections(validateSelection({ sections: [{ heading: 'Rails・Ruby', ids: ['c1'] }, { heading: '公式・リリース', ids: ['c2'] }] }, file)));
  assert.ok(html.includes('Rails・Ruby'));
  assert.ok(html.includes('はてブ · 120 users'));
  assert.ok(html.includes('>Claude Code releases<'));
  assert.ok(text.includes('■ Rails・Ruby\n- Rails 8.1（はてブ · 120 users）\n  https://example.com/c1\n'));
  assert.ok(text.includes('- v2.1.0（Claude Code releases）\n  https://example.com/c2\n'));
});

test('renderDigest は failures と stale を末尾に出し、なければ欄を出さない', () => {
  const file = fileWith([cand('c1')], {
    failures: [{ sourceId: 'x', sourceName: 'X Blog', error: 'HTTP 404' }],
    stale: [{ sourceId: 'y', sourceName: 'Y Blog', latestPublishedAt: '2026-10-01T00:00:00.000Z' }],
  });
  const sections = okSections(validateSelection({ sections: [{ heading: 'A', ids: ['c1'] }] }, file));
  const { html, text } = renderDigest(file, sections);
  for (const body of [html, text]) {
    assert.ok(body.includes('取得できなかった情報源'));
    assert.ok(body.includes('X Blog: HTTP 404'));
    assert.ok(body.includes('更新が止まっている可能性のある情報源'));
    assert.ok(body.includes('Y Blog（最新: 2026-10-01）'));
  }
  const clean = renderDigest(fileWith([cand('c1')]), sections);
  assert.ok(!clean.text.includes('取得できなかった情報源'));
  assert.ok(!clean.html.includes('更新が止まっている'));
});

test('renderDigest は 0 件の日も本文を作る', () => {
  const file = fileWith([], { failures: [{ sourceId: 'x', sourceName: 'X', error: 'timeout' }] });
  const r = renderDigest(file, []);
  assert.equal(r.subject, '技術記事ダイジェスト 2026-12-03（0件）');
  assert.ok(r.text.includes('本日の新着記事はありませんでした。'));
  assert.ok(r.html.includes('本日の新着記事はありませんでした。'));
  assert.ok(r.text.includes('X: timeout'));
});

test('renderDigest の style 属性は二重引用符を含まず、属性が途中で切れない', () => {
  const file = fileWith([cand('c1')]);
  const { html } = renderDigest(file, okSections(validateSelection({ sections: [{ heading: 'A', ids: ['c1'] }] }, file)));
  const tags = html.match(/<[a-z0-9]+ style="[^>]*>/g) ?? [];
  assert.ok(tags.length > 0);
  for (const tag of tags) assert.match(tag, /^<[a-z0-9]+ style="[^"]*"( href="[^"]*")?>$|^<a href="[^"]*" style="[^"]*">$/, tag);
});

test('renderDigest はすべての情報源の取得に失敗した日に、その旨を本文に書く', () => {
  const failures = [
    { sourceId: 'x', sourceName: 'X', error: 'network error: fetch failed' },
    { sourceId: 'y', sourceName: 'Y', error: 'timeout' },
  ];
  const all = renderDigest(fileWith([], { sourceCount: 2, failures }), []);
  assert.ok(all.text.includes('すべての情報源の取得に失敗しました'));
  assert.ok(all.html.includes('すべての情報源の取得に失敗しました'));
  assert.ok(!all.text.includes('本日の新着記事はありませんでした。'));
  const some = renderDigest(fileWith([], { sourceCount: 3, failures }), []);
  assert.ok(!some.text.includes('すべての情報源の取得に失敗しました'));
});
