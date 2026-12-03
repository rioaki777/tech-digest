export type SourceType = 'feed' | 'zenn_api' | 'qiita_api' | 'devto_api';
export type Category = 'official' | 'aggregator_jp' | 'company_jp' | 'community_en' | 'blog_en';
export type Freshness = 'published' | 'first_seen';

export interface Source {
  id: string;
  name: string;
  type: SourceType;
  url: string;
  category: Category;
  alwaysInclude: boolean;
  includeTitle: RegExp | null;
  excludeTitle: RegExp | null;
  freshness: Freshness;
  staleDays: number;
  enabled: boolean;
}

export type PopularityKind = 'hatena' | 'hn' | 'zenn' | 'qiita' | 'devto';

export interface Popularity {
  kind: PopularityKind;
  value: number;
}

/** publishedAt は ISO 8601。不明なら null。 */
export interface RawItem {
  title: string;
  url: string;
  publishedAt: string | null;
  popularity: Popularity | null;
}

export type SourceFetchResult =
  | { source: Source; ok: true; items: RawItem[] }
  | { source: Source; ok: false; error: string };

export interface Candidate {
  id: string;
  title: string;
  url: string;
  sourceId: string;
  sourceName: string;
  category: Category;
  publishedAt: string | null;
  popularity: Popularity | null;
  alwaysInclude: boolean;
}

export interface SourceFailure {
  sourceId: string;
  sourceName: string;
  error: string;
}

export interface StaleSource {
  sourceId: string;
  sourceName: string;
  latestPublishedAt: string;
}

export interface CandidatesFile {
  date: string;
  generatedAt: string;
  /** 取得を試みた（有効な）情報源の数。 */
  sourceCount: number;
  candidates: Candidate[];
  failures: SourceFailure[];
  stale: StaleSource[];
}

/** shownOn は YYYY-MM-DD。 */
export interface KnownEntry {
  firstSeen: string;
  lastSeen: string;
  shownOn: string | null;
}

/** entries のキーは normalizeUrl の結果。 */
export interface KnownStore {
  version: 1;
  entries: Record<string, KnownEntry>;
}
