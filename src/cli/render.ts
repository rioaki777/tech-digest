import { readFile, writeFile } from 'node:fs/promises';
import { localDate } from '../dates.ts';
import { markShown, readKnown, writeKnown } from '../known.ts';
import { dateArg, isMain, repoRoot, resolvePaths } from '../paths.ts';
import { renderDigest, validateSelection } from '../render.ts';
import type { CandidatesFile } from '../types.ts';
import { normalizeUrl } from '../url.ts';

export type RenderResult =
  | { ok: true; subject: string; subjectTxt: string; bodyHtml: string; bodyTxt: string; count: number; failureCount: number; staleCount: number }
  | { ok: false; errors: string[] };

export interface RunRenderOptions {
  root: string;
  now: Date;
  date?: string;
}

async function readJson(path: string, label: string): Promise<{ value: unknown } | { error: string }> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return { error: `${label} がありません: ${path}` };
  }
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    return { error: `${label} が JSON として読めません（${path}）: ${(e as Error).message}` };
  }
}

/** selection.json を検証して件名と本文を書き、成功したら載せた記事を記録する。 */
export async function runRender(opts: RunRenderOptions): Promise<RenderResult> {
  const date = opts.date ?? localDate(opts.now);
  const paths = resolvePaths(opts.root, date);

  const candidates = await readJson(paths.candidatesJson, 'candidates.json');
  if ('error' in candidates) return { ok: false, errors: [candidates.error] };
  const selection = await readJson(paths.selectionJson, 'selection.json');
  if ('error' in selection) return { ok: false, errors: [selection.error] };

  const file = candidates.value as CandidatesFile;
  const validated = validateSelection(selection.value, file);
  if (!validated.ok) return validated;

  const { subject, html, text } = renderDigest(file, validated.sections);
  await writeFile(paths.subjectTxt, subject + '\n', 'utf8');
  await writeFile(paths.bodyHtml, html, 'utf8');
  await writeFile(paths.bodyTxt, text, 'utf8');

  const { store } = await readKnown(paths.known);
  const urls = validated.sections.flatMap((s) => s.items.map((c) => normalizeUrl(c.url)));
  markShown(store, urls, date, opts.now);
  await writeKnown(paths.known, store);

  return {
    ok: true,
    subject,
    subjectTxt: paths.subjectTxt,
    bodyHtml: paths.bodyHtml,
    bodyTxt: paths.bodyTxt,
    count: urls.length,
    failureCount: file.failures.length,
    staleCount: file.stale.length,
  };
}

async function main(): Promise<void> {
  try {
    const result = await runRender({ root: repoRoot(), now: new Date(), date: dateArg(process.argv.slice(2)) });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (!result.ok) process.exitCode = 2;
  } catch (e) {
    process.stderr.write(`render の失敗: ${(e as Error).message}\n`);
    process.exitCode = 1;
  }
}

if (isMain(import.meta.url)) await main();
