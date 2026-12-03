import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl } from '../src/url.ts';

test('normalizeUrl は追跡用パラメータ・末尾スラッシュ・http/https・ハッシュの違いを無視する', () => {
  assert.equal(normalizeUrl('http://Example.com/a/?utm_source=x&id=3#top'), 'https://example.com/a?id=3');
  assert.equal(normalizeUrl('https://example.com/a'), normalizeUrl('https://example.com/a/'));
  assert.equal(normalizeUrl('https://example.com/?fbclid=1&gclid=2'), 'https://example.com/');
});

test('normalizeUrl は URL でない文字列をそのまま返す', () => {
  assert.equal(normalizeUrl('not a url'), 'not a url');
});
