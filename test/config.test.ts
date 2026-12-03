import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadSources, readSources, ConfigError } from '../src/config.ts';

test('loadSources は既定値を埋める', () => {
  const [s] = loadSources('- {id: a, name: A, type: feed, url: "https://a.example/feed", category: official}');
  assert.equal(s.alwaysInclude, false);
  assert.equal(s.freshness, 'published');
  assert.equal(s.staleDays, 30);
  assert.equal(s.enabled, true);
  assert.equal(s.includeTitle, null);
  assert.equal(s.excludeTitle, null);
});

test('loadSources は snake_case のキーを読む', () => {
  const [s] = loadSources('- {id: a, name: A, type: zenn_api, url: "https://a.example", category: aggregator_jp, always_include: true, freshness: first_seen, stale_days: 180, enabled: false}');
  assert.equal(s.alwaysInclude, true);
  assert.equal(s.freshness, 'first_seen');
  assert.equal(s.staleDays, 180);
  assert.equal(s.enabled, false);
});

test('loadSources は exclude_title を大文字小文字を区別しない正規表現にする', () => {
  const [s] = loadSources('- {id: a, name: A, type: feed, url: "https://a.example", category: official, exclude_title: alpha}');
  assert.ok(s.excludeTitle!.test('v1.0.0-ALPHA.1'));
});

test('loadSources は不正な項目を ConfigError にし、メッセージに id を入れる', () => {
  const base = 'name: A, url: "https://a.example", category: official';
  assert.throws(() => loadSources(`- {id: a, type: feed, ${base}}\n- {id: a, type: feed, ${base}}`), (e: unknown) => e instanceof ConfigError && /id: a/.test((e as Error).message));
  assert.throws(() => loadSources(`- {id: a, type: html, ${base}}`), /id: a/);
  assert.throws(() => loadSources('- {id: a, name: A, type: feed, url: "https://a.example", category: blog}'), /id: a/);
  assert.throws(() => loadSources(`- {id: a, type: feed, ${base}, freshness: weekly}`), /id: a/);
  assert.throws(() => loadSources('- {id: a, name: A, type: feed, category: official}'), /id: a/);
  assert.throws(() => loadSources(`- {id: a, type: feed, ${base}, include_title: "("}`), /id: a/);
});

test('loadSources は配列でない文書を ConfigError にする', () => {
  assert.throws(() => loadSources('a: 1'), ConfigError);
});

test('config/sources.yaml を読める。id が一意で、Claude Code releases が always_include', async () => {
  const sources = await readSources(fileURLToPath(new URL('../config/sources.yaml', import.meta.url)));
  assert.ok(sources.length >= 60, `件数: ${sources.length}`);
  assert.equal(sources.find((s) => s.id === 'claude-code-releases')?.alwaysInclude, true);
  for (const id of ['claude-blog', 'anthropic-news', 'anthropic-engineering']) {
    assert.equal(sources.find((s) => s.id === id)?.alwaysInclude, true, id);
  }
});
