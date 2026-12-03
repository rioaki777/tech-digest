import { mkdir, writeFile } from 'node:fs/promises';
import { readSources, ConfigError } from '../config.ts';
import { buildCandidates } from '../candidates.ts';
import { localDate } from '../dates.ts';
import { formatCandidatesText } from '../format.ts';
import { fetchSource } from '../http.ts';
import type { FetchImpl } from '../http.ts';
import { pruneKnown, readKnown, recordSeen, writeKnown } from '../known.ts';
import { dateArg, isMain, repoRoot, resolvePaths } from '../paths.ts';
import type { CandidatesFile } from '../types.ts';
import { normalizeUrl } from '../url.ts';

export interface FetchSummary {
  date: string;
  candidatesJson: string;
  candidatesTxt: string;
  selectionJson: string;
  candidateCount: number;
  failureCount: number;
  staleCount: number;
  warnings: string[];
}

export interface RunFetchOptions {
  root: string;
  now: Date;
  date?: string;
  fetchImpl?: FetchImpl;
  env?: Record<string, string | undefined>;
}

/** 全情報源を取得し、候補一覧と既知の記事の記録を書く。 */
export async function runFetch(opts: RunFetchOptions): Promise<FetchSummary> {
  const date = opts.date ?? localDate(opts.now);
  const paths = resolvePaths(opts.root, date);
  const env = opts.env ?? process.env;
  const sources = (await readSources(paths.sources)).filter((s) => s.enabled);

  const results = await Promise.all(
    sources.map((s) => fetchSource(s, { fetchImpl: opts.fetchImpl, qiitaToken: env['QIITA_TOKEN'] || undefined })),
  );

  const { store, warning } = await readKnown(paths.known);
  const urls = results.flatMap((r) => (r.ok ? r.items.map((it) => normalizeUrl(it.url)) : []));
  recordSeen(store, urls, opts.now);
  const built = buildCandidates(results, store, opts.now, date);
  pruneKnown(store, opts.now);
  await writeKnown(paths.known, store);

  const file: CandidatesFile = { date, generatedAt: opts.now.toISOString(), sourceCount: sources.length, ...built };
  await mkdir(paths.outDir, { recursive: true });
  await writeFile(paths.candidatesJson, JSON.stringify(file, null, 2) + '\n', 'utf8');
  await writeFile(paths.candidatesTxt, formatCandidatesText(file), 'utf8');

  return {
    date,
    candidatesJson: paths.candidatesJson,
    candidatesTxt: paths.candidatesTxt,
    selectionJson: paths.selectionJson,
    candidateCount: file.candidates.length,
    failureCount: file.failures.length,
    staleCount: file.stale.length,
    warnings: warning ? [warning] : [],
  };
}

async function main(): Promise<void> {
  try {
    const summary = await runFetch({ root: repoRoot(), now: new Date(), date: dateArg(process.argv.slice(2)) });
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } catch (e) {
    const kind = e instanceof ConfigError ? '設定ファイルの誤り' : 'fetch の失敗';
    process.stderr.write(`${kind}: ${(e as Error).message}\n`);
    process.exitCode = 1;
  }
}

if (isMain(import.meta.url)) await main();
