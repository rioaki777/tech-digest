import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFeed, FeedParseError } from '../src/parsers/feed.ts';

const read = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('RSS 2.0 を読む。CDATA と実体参照を文字に戻す', () => {
  const items = parseFeed(read('rss2.xml'));
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Rails & Hotwire <入門>');
  assert.equal(items[0].url, 'https://example.com/posts/1');
  assert.equal(items[0].publishedAt, '2026-12-02T01:00:00.000Z');
  assert.equal(items[0].popularity, null);
});

test('タイトルの前後の空白を除き、連続する空白を 1 つにまとめる', () => {
  const items = parseFeed(read('rss2.xml'));
  assert.equal(items[1].title, 'TypeScript & Node の 新機能');
});

test('はてなの RDF から hatena:bookmarkcount を人気度として読む', () => {
  const items = parseFeed(read('hatena.rdf'));
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].popularity, { kind: 'hatena', value: 120 });
  assert.equal(items[0].url, 'https://example.jp/claude-code');
  assert.equal(items[0].publishedAt, '2026-12-02T03:00:00.000Z');
});

test('Atom は rel=alternate のリンクを使い、published がなければ updated を使う', () => {
  const items = parseFeed(read('atom.xml'));
  assert.equal(items[0].url, 'https://github.com/anthropics/claude-code/releases/tag/v2.1.0');
  assert.equal(items[0].publishedAt, '2026-12-02T03:00:00.000Z');
  assert.equal(items[1].url, 'https://github.com/anthropics/claude-code/releases/tag/v2.0.9');
  assert.equal(items[1].publishedAt, '2026-12-01T00:00:00.000Z');
});

test('hnrss の description から Points を人気度として読む', () => {
  const items = parseFeed(read('hnrss.xml'));
  assert.deepEqual(items[0].popularity, { kind: 'hn', value: 491 });
});

test('読めない日時は null にし、タイトルか URL がない項目は捨てる', () => {
  const xml = '<rss><channel><item><title>A</title><link>https://a.example/</link><pubDate>不明</pubDate></item><item><title>B</title></item></channel></rss>';
  const items = parseFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].publishedAt, null);
});

test('項目が 1 件だけのフィードも配列として読む', () => {
  const xml = '<rss><channel><item><title>A</title><link>https://a.example/</link></item></channel></rss>';
  assert.equal(parseFeed(xml).length, 1);
});

test('フィードでない文書は FeedParseError を投げる', () => {
  assert.throws(() => parseFeed('<!DOCTYPE html><html><body>Error</body></html>'), FeedParseError);
  assert.throws(() => parseFeed('not xml at all'), FeedParseError);
});

test('範囲外の数値文字参照があってもフィード全体を失敗にせず、そのまま残す', () => {
  const xml = '<rss><channel><item><title><![CDATA[A &#99999999; B]]></title><link>https://a.example/</link></item></channel></rss>';
  assert.equal(parseFeed(xml)[0].title, 'A &#99999999; B');
});
