import type { Candidate, CandidatesFile, KnownStore, RawItem, Source, SourceFetchResult, SourceFailure, StaleSource } from './types.ts';
import { normalizeUrl } from './url.ts';

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

export interface BuildOptions {
  windowHours?: number;
  maxAgeDays?: number;
  cap?: number;
}

type Draft = Omit<Candidate, 'id'> & { key: string };

function latestPublished(items: RawItem[]): string | null {
  let latest: number | null = null;
  for (const it of items) {
    if (!it.publishedAt) continue;
    const t = Date.parse(it.publishedAt);
    if (!Number.isNaN(t) && (latest === null || t > latest)) latest = t;
  }
  return latest === null ? null : new Date(latest).toISOString();
}

function isFresh(source: Source, item: RawItem, firstSeen: number, now: number, windowMs: number, maxAgeMs: number): boolean {
  const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  const hasPublished = !Number.isNaN(published);
  if (source.freshness === 'first_seen') {
    return now - firstSeen <= windowMs && (!hasPublished || now - published <= maxAgeMs);
  }
  return hasPublished ? now - published <= windowMs : now - firstSeen <= windowMs;
}

/** 同じ記事が複数あるとき、a を b より優先するか。 */
function preferred(a: Draft, b: Draft): boolean {
  if (a.alwaysInclude !== b.alwaysInclude) return a.alwaysInclude;
  if ((a.popularity !== null) !== (b.popularity !== null)) return a.popularity !== null;
  return false;
}

function rank(a: Draft, b: Draft): number {
  if (a.alwaysInclude !== b.alwaysInclude) return a.alwaysInclude ? -1 : 1;
  const pa = a.popularity?.value ?? -1;
  const pb = b.popularity?.value ?? -1;
  if (pa !== pb) return pb - pa;
  const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
  const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
  return tb - ta;
}

/**
 * 取得結果から候補一覧を作る。
 * known には今回の取得分の firstSeen がすでに記録されていてもいなくてもよい（記録がなければ now とみなす）。
 */
export function buildCandidates(
  results: SourceFetchResult[],
  known: KnownStore,
  now: Date,
  today: string,
  opts: BuildOptions = {},
): Pick<CandidatesFile, 'candidates' | 'failures' | 'stale'> {
  const windowMs = (opts.windowHours ?? 48) * HOUR_MS;
  const maxAgeMs = (opts.maxAgeDays ?? 7) * DAY_MS;
  const cap = opts.cap ?? 600;
  const nowMs = now.getTime();

  const failures: SourceFailure[] = [];
  const stale: StaleSource[] = [];
  const byKey = new Map<string, Draft>();

  for (const result of results) {
    const { source } = result;
    if (!result.ok) {
      failures.push({ sourceId: source.id, sourceName: source.name, error: result.error });
      continue;
    }

    const latest = latestPublished(result.items);
    if (latest && nowMs - Date.parse(latest) > source.staleDays * DAY_MS) {
      stale.push({ sourceId: source.id, sourceName: source.name, latestPublishedAt: latest });
    }

    for (const it of result.items) {
      if (source.includeTitle && !source.includeTitle.test(it.title)) continue;
      if (source.excludeTitle && source.excludeTitle.test(it.title)) continue;
      const key = normalizeUrl(it.url);
      const entry = known.entries[key];
      if (entry?.shownOn && entry.shownOn < today) continue;
      const firstSeen = entry ? Date.parse(entry.firstSeen) : nowMs;
      if (!isFresh(source, it, Number.isNaN(firstSeen) ? nowMs : firstSeen, nowMs, windowMs, maxAgeMs)) continue;

      const draft: Draft = {
        key,
        title: it.title,
        url: it.url,
        sourceId: source.id,
        sourceName: source.name,
        category: source.category,
        publishedAt: it.publishedAt,
        popularity: it.popularity,
        alwaysInclude: source.alwaysInclude,
      };
      const existing = byKey.get(key);
      if (!existing || preferred(draft, existing)) byKey.set(key, draft);
    }
  }

  let drafts = [...byKey.values()];
  if (drafts.length > cap) drafts = drafts.sort(rank).slice(0, cap);

  const candidates: Candidate[] = drafts.map(({ key: _key, ...rest }, i) => ({ id: `c${i + 1}`, ...rest }));
  return { candidates, failures, stale };
}
