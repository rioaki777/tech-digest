import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseZennApi, parseQiitaApi, parseDevtoApi } from '../src/parsers/api.ts';
import { parseSourceBody } from '../src/parsers/index.ts';
import { FeedParseError } from '../src/parsers/feed.ts';

test('parseZennApi は path を絶対 URL にし、liked_count を人気度にする', () => {
  const body = JSON.stringify({ articles: [{ title: 'T', path: '/u/articles/x', published_at: '2026-12-02T10:00:00+09:00', liked_count: 50 }] });
  assert.deepEqual(parseZennApi(body), [
    { title: 'T', url: 'https://zenn.dev/u/articles/x', publishedAt: '2026-12-02T01:00:00.000Z', popularity: { kind: 'zenn', value: 50 } },
  ]);
});

test('parseQiitaApi は stocks_count を人気度にする', () => {
  const body = JSON.stringify([{ title: 'Q', url: 'https://qiita.com/u/items/1', created_at: '2026-12-02T10:00:00+09:00', stocks_count: 8 }]);
  assert.deepEqual(parseQiitaApi(body), [
    { title: 'Q', url: 'https://qiita.com/u/items/1', publishedAt: '2026-12-02T01:00:00.000Z', popularity: { kind: 'qiita', value: 8 } },
  ]);
});

test('parseDevtoApi は positive_reactions_count を人気度にする', () => {
  const body = JSON.stringify([{ title: 'D', url: 'https://dev.to/u/d', published_at: '2026-12-02T01:00:00Z', positive_reactions_count: 30 }]);
  assert.deepEqual(parseDevtoApi(body), [
    { title: 'D', url: 'https://dev.to/u/d', publishedAt: '2026-12-02T01:00:00.000Z', popularity: { kind: 'devto', value: 30 } },
  ]);
});

test('タイトルか URL のない項目は捨てる', () => {
  const body = JSON.stringify([{ title: '', url: 'https://dev.to/x' }, { title: 'ok', url: 'https://dev.to/y' }]);
  assert.equal(parseDevtoApi(body).length, 1);
});

test('JSON でない本文や想定と違う形は FeedParseError', () => {
  assert.throws(() => parseSourceBody('zenn_api', '<html>'), FeedParseError);
  assert.throws(() => parseSourceBody('qiita_api', '{"message":"rate limit"}'), FeedParseError);
  assert.throws(() => parseSourceBody('devto_api', '{"error":"x"}'), FeedParseError);
});

test('parseSourceBody は feed を parseFeed に振り分ける', () => {
  const xml = '<rss><channel><item><title>A</title><link>https://a.example/</link></item></channel></rss>';
  assert.equal(parseSourceBody('feed', xml)[0].title, 'A');
});
