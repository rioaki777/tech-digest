import type { Popularity, PopularityKind, RawItem } from '../types.ts';
import { parseDate } from '../dates.ts';
import { FeedParseError } from './feed.ts';

type Obj = Record<string, unknown>;

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new FeedParseError('JSON として読めません');
  }
}

function asArray(v: unknown, what: string): Obj[] {
  if (!Array.isArray(v)) throw new FeedParseError(`${what} が配列ではありません`);
  return v.filter((x): x is Obj => x != null && typeof x === 'object');
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function popularity(kind: PopularityKind, v: unknown): Popularity | null {
  return typeof v === 'number' && Number.isFinite(v) ? { kind, value: v } : null;
}

function toItems(rows: Obj[], map: (row: Obj) => { title: string; url: string; date: unknown; pop: Popularity | null }): RawItem[] {
  const out: RawItem[] = [];
  for (const row of rows) {
    const { title, url, date, pop } = map(row);
    if (!title || !url) continue;
    out.push({ title: title.replace(/\s+/g, ' '), url, publishedAt: parseDate(str(date)), popularity: pop });
  }
  return out;
}

/** Zenn の非公式 API（/api/articles）。 */
export function parseZennApi(body: string): RawItem[] {
  const doc = parseJson(body);
  const rows = asArray(doc && typeof doc === 'object' ? (doc as Obj)['articles'] : undefined, 'articles');
  return toItems(rows, (r) => ({
    title: str(r['title']),
    url: str(r['path']) ? `https://zenn.dev${str(r['path'])}` : '',
    date: r['published_at'],
    pop: popularity('zenn', r['liked_count']),
  }));
}

/** Qiita API v2（/api/v2/items）。 */
export function parseQiitaApi(body: string): RawItem[] {
  const rows = asArray(parseJson(body), 'Qiita の応答');
  return toItems(rows, (r) => ({
    title: str(r['title']),
    url: str(r['url']),
    date: r['created_at'],
    pop: popularity('qiita', r['stocks_count']),
  }));
}

/** dev.to API（/api/articles）。 */
export function parseDevtoApi(body: string): RawItem[] {
  const rows = asArray(parseJson(body), 'dev.to の応答');
  return toItems(rows, (r) => ({
    title: str(r['title']),
    url: str(r['url']),
    date: r['published_at'],
    pop: popularity('devto', r['positive_reactions_count']),
  }));
}
