import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import type { Category, Freshness, Source, SourceType } from './types.ts';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const TYPES: readonly SourceType[] = ['feed', 'zenn_api', 'qiita_api', 'devto_api'];
const CATEGORIES: readonly Category[] = ['official', 'aggregator_jp', 'company_jp', 'community_en', 'blog_en'];
const FRESHNESS: readonly Freshness[] = ['published', 'first_seen'];
const DEFAULT_STALE_DAYS = 30;

type Obj = Record<string, unknown>;

function regex(v: unknown, id: string, key: string): RegExp | null {
  if (v == null || v === '') return null;
  try {
    return new RegExp(String(v), 'i');
  } catch (e) {
    throw new ConfigError(`${key} の正規表現が不正です（id: ${id}）: ${(e as Error).message}`);
  }
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], id: string, key: string): T {
  if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
  throw new ConfigError(`${key} は ${allowed.join(' / ')} のどれかにしてください（id: ${id}、値: ${String(v)}）`);
}

function toSource(raw: unknown, index: number): Source {
  if (raw == null || typeof raw !== 'object') throw new ConfigError(`${index + 1} 番目の項目がオブジェクトではありません`);
  const r = raw as Obj;
  const id = typeof r['id'] === 'string' && r['id'] ? r['id'] : '';
  if (!id) throw new ConfigError(`${index + 1} 番目の項目に id がありません`);
  const name = typeof r['name'] === 'string' && r['name'] ? r['name'] : '';
  if (!name) throw new ConfigError(`name がありません（id: ${id}）`);
  const url = typeof r['url'] === 'string' && /^https?:\/\//.test(r['url']) ? r['url'] : '';
  if (!url) throw new ConfigError(`url がないか http(s) ではありません（id: ${id}）`);
  const staleDays = r['stale_days'] == null ? DEFAULT_STALE_DAYS : Number(r['stale_days']);
  if (!Number.isFinite(staleDays) || staleDays <= 0) throw new ConfigError(`stale_days は正の数にしてください（id: ${id}）`);
  return {
    id,
    name,
    type: oneOf(r['type'], TYPES, id, 'type'),
    url,
    category: oneOf(r['category'], CATEGORIES, id, 'category'),
    alwaysInclude: r['always_include'] === true,
    includeTitle: regex(r['include_title'], id, 'include_title'),
    excludeTitle: regex(r['exclude_title'], id, 'exclude_title'),
    freshness: r['freshness'] == null ? 'published' : oneOf(r['freshness'], FRESHNESS, id, 'freshness'),
    staleDays,
    enabled: r['enabled'] !== false,
  };
}

/** sources.yaml の文字列を読み、検証して Source の配列にする。 */
export function loadSources(yamlText: string): Source[] {
  let doc: unknown;
  try {
    doc = parse(yamlText);
  } catch (e) {
    throw new ConfigError(`YAML として読めません: ${(e as Error).message}`);
  }
  if (!Array.isArray(doc)) throw new ConfigError('sources.yaml は情報源の配列にしてください');
  const sources = doc.map(toSource);
  const seen = new Set<string>();
  for (const s of sources) {
    if (seen.has(s.id)) throw new ConfigError(`id が重複しています（id: ${s.id}）`);
    seen.add(s.id);
  }
  return sources;
}

export async function readSources(path: string): Promise<Source[]> {
  return loadSources(await readFile(path, 'utf8'));
}
