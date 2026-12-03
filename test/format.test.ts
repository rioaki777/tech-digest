import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCandidatesText, formatPopularity } from '../src/format.ts';
import type { CandidatesFile } from '../src/types.ts';

test('formatPopularity は種類ごとの単位を付ける', () => {
  assert.equal(formatPopularity({ kind: 'hatena', value: 123 }), '123 users');
  assert.equal(formatPopularity({ kind: 'hn', value: 340 }), '340pt');
  assert.equal(formatPopularity({ kind: 'zenn', value: 50 }), '50 いいね');
  assert.equal(formatPopularity({ kind: 'qiita', value: 8 }), '8 ストック');
  assert.equal(formatPopularity({ kind: 'devto', value: 30 }), '30 reactions');
});

test('formatCandidatesText は 1 候補 1 行で URL を含まない', () => {
  const file: CandidatesFile = {
    date: '2026-12-03',
    generatedAt: '2026-12-03T00:00:00.000Z',
    sourceCount: 3,
    failures: [],
    stale: [],
    candidates: [
      { id: 'c1', title: 'v2.1.0', url: 'https://github.com/x', sourceId: 'cc', sourceName: 'Claude Code releases', category: 'official', publishedAt: null, popularity: null, alwaysInclude: true },
      { id: 'c2', title: 'Rails 8.1 の新機能まとめ', url: 'https://example.jp/r', sourceId: 'h', sourceName: 'はてブ', category: 'aggregator_jp', publishedAt: null, popularity: { kind: 'hatena', value: 123 }, alwaysInclude: false },
      { id: 'c3', title: 'Tab\tin title', url: 'https://example.jp/t', sourceId: 'z', sourceName: 'Zenn', category: 'aggregator_jp', publishedAt: null, popularity: null, alwaysInclude: false },
    ],
  };
  assert.equal(
    formatCandidatesText(file),
    [
      '# 候補 3 件（2026-12-03）。列: id / [category] 情報源 / タイトル / 人気度か (always)',
      'c1\t[official] Claude Code releases\tv2.1.0\t(always)',
      'c2\t[aggregator_jp] はてブ\tRails 8.1 の新機能まとめ\t123 users',
      'c3\t[aggregator_jp] Zenn\tTab in title\t',
      '',
    ].join('\n'),
  );
  assert.ok(!formatCandidatesText(file).includes('https://'));
});
