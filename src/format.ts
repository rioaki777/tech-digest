import type { CandidatesFile, Popularity } from './types.ts';

const UNITS: Record<Popularity['kind'], (v: number) => string> = {
  hatena: (v) => `${v} users`,
  hn: (v) => `${v}pt`,
  zenn: (v) => `${v} いいね`,
  qiita: (v) => `${v} ストック`,
  devto: (v) => `${v} reactions`,
};

export function formatPopularity(p: Popularity): string {
  return UNITS[p.kind](p.value);
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Claude に読ませる候補一覧。1 候補 1 行で、トークンを減らすため URL は含めない。 */
export function formatCandidatesText(file: CandidatesFile): string {
  const lines = [`# 候補 ${file.candidates.length} 件（${file.date}）。列: id / [category] 情報源 / タイトル / 人気度か (always)`];
  for (const c of file.candidates) {
    const extra = c.alwaysInclude ? '(always)' : c.popularity ? formatPopularity(c.popularity) : '';
    lines.push(`${c.id}\t[${c.category}] ${oneLine(c.sourceName)}\t${oneLine(c.title)}\t${extra}`);
  }
  return lines.join('\n') + '\n';
}
