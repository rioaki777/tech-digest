import type { Popularity, RawItem, Source, SourceFetchResult } from '../src/types.ts';

export function makeSource(overrides: Partial<Source> = {}): Source {
  return {
    id: 's1',
    name: 'Source1',
    type: 'feed',
    url: 'https://s1.example/feed',
    category: 'aggregator_jp',
    alwaysInclude: false,
    includeTitle: null,
    excludeTitle: null,
    freshness: 'published',
    staleDays: 30,
    enabled: true,
    ...overrides,
  };
}

export function item(title: string, url: string, publishedAt: string | null, popularity: Popularity | null = null): RawItem {
  return { title, url, publishedAt, popularity };
}

export function ok(source: Source, items: RawItem[]): SourceFetchResult {
  return { source, ok: true, items };
}

export const NOW = new Date('2026-12-03T00:00:00Z');
export const TODAY = '2026-12-03';

/** NOW から hours 時間前の ISO。 */
export function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 3600_000).toISOString();
}
