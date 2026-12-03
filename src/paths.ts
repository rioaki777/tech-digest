import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Paths {
  sources: string;
  known: string;
  outDir: string;
  candidatesJson: string;
  candidatesTxt: string;
  selectionJson: string;
  subjectTxt: string;
  bodyHtml: string;
  bodyTxt: string;
}

export function resolvePaths(root: string, date: string): Paths {
  const outDir = join(root, 'out', date);
  return {
    sources: join(root, 'config', 'sources.yaml'),
    known: join(root, 'state', 'known.json'),
    outDir,
    candidatesJson: join(outDir, 'candidates.json'),
    candidatesTxt: join(outDir, 'candidates.txt'),
    selectionJson: join(outDir, 'selection.json'),
    subjectTxt: join(outDir, 'subject.txt'),
    bodyHtml: join(outDir, 'body.html'),
    bodyTxt: join(outDir, 'body.txt'),
  };
}

/** このリポジトリのルート（src の 1 つ上）。 */
export function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** argv から --date YYYY-MM-DD を読む。 */
export function dateArg(argv: string[]): string | undefined {
  const i = argv.indexOf('--date');
  if (i === -1) return undefined;
  const v = argv[i + 1];
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('--date は YYYY-MM-DD で指定してください');
  return v;
}

/** このモジュールが node で直接実行されたか。 */
export function isMain(moduleUrl: string): boolean {
  const entry = process.argv[1];
  return entry !== undefined && resolve(entry) === resolve(fileURLToPath(moduleUrl));
}
