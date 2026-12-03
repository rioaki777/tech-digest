import type { Candidate, CandidatesFile } from './types.ts';
import { formatPopularity } from './format.ts';

export interface Section {
  heading: string;
  items: Candidate[];
}

export type ValidationResult = { ok: true; sections: Section[] } | { ok: false; errors: string[] };

const MAX_REGULAR = 40;

/** Claude が書いた selection.json を検証し、見出しごとの候補にする。 */
export function validateSelection(selection: unknown, file: CandidatesFile): ValidationResult {
  const raw = selection as { sections?: unknown } | null;
  if (raw == null || typeof raw !== 'object' || !Array.isArray(raw.sections)) {
    return { ok: false, errors: ['selection.json は {"sections": [{"heading": "...", "ids": ["c1"]}]} の形にしてください'] };
  }
  const byId = new Map(file.candidates.map((c) => [c.id, c]));
  const errors: string[] = [];
  const counts = new Map<string, number>();
  const sections: Section[] = [];

  raw.sections.forEach((s: unknown, i: number) => {
    const sec = s as { heading?: unknown; ids?: unknown } | null;
    const heading = typeof sec?.heading === 'string' ? sec.heading.trim() : '';
    if (!heading) {
      errors.push(`${i + 1} 番目の見出し（heading）が空です`);
      return;
    }
    if (!Array.isArray(sec?.ids) || !sec.ids.every((id) => typeof id === 'string')) {
      errors.push(`見出し「${heading}」の ids は文字列の配列にしてください`);
      return;
    }
    const items: Candidate[] = [];
    for (const id of sec.ids as string[]) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
      const c = byId.get(id);
      if (!c) errors.push(`存在しない id です: ${id}（見出し「${heading}」）`);
      else items.push(c);
    }
    if (items.length > 0) sections.push({ heading, items });
  });

  for (const [id, n] of counts) {
    if (n > 1) errors.push(`${id} が ${n} 回出てきます。1 回だけにしてください`);
  }
  for (const c of file.candidates) {
    if (c.alwaysInclude && !counts.has(c.id)) errors.push(`必ず載せる候補が選ばれていません: ${c.id}「${c.title}」`);
  }
  const regular = [...counts.keys()].filter((id) => byId.get(id) && !byId.get(id)!.alwaysInclude).length;
  if (regular > MAX_REGULAR) errors.push(`(always) 以外の候補が ${regular} 件あります。${MAX_REGULAR} 件以下にしてください`);

  return errors.length > 0 ? { ok: false, errors } : { ok: true, sections };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function meta(c: Candidate): string {
  return c.popularity ? `${c.sourceName} · ${formatPopularity(c.popularity)}` : c.sourceName;
}

const EMPTY_MESSAGE = '本日の新着記事はありませんでした。';
const ALL_FAILED_MESSAGE = 'すべての情報源の取得に失敗しました。実行 PC のネットワークを確かめてください。';
const FAILURES_HEADING = '取得できなかった情報源';
const STALE_HEADING = '更新が止まっている可能性のある情報源';

function footerLines(file: CandidatesFile): { heading: string; lines: string[] }[] {
  const blocks: { heading: string; lines: string[] }[] = [];
  if (file.failures.length > 0) blocks.push({ heading: FAILURES_HEADING, lines: file.failures.map((f) => `${f.sourceName}: ${f.error}`) });
  if (file.stale.length > 0) {
    blocks.push({ heading: STALE_HEADING, lines: file.stale.map((s) => `${s.sourceName}（最新: ${s.latestPublishedAt.slice(0, 10)}）`) });
  }
  return blocks;
}

const STYLE = {
  // style 属性は二重引用符で囲むので、中では一重引用符を使う
  body: "margin:0;padding:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Hiragino Sans',Meiryo,sans-serif;color:#222;line-height:1.6;",
  h1: 'font-size:18px;margin:0 0 16px;',
  h2: 'font-size:16px;margin:24px 0 8px;padding-bottom:4px;border-bottom:1px solid #ddd;',
  ul: 'margin:0;padding-left:20px;',
  li: 'margin:0 0 8px;',
  a: 'color:#1a5fb4;text-decoration:none;',
  meta: 'color:#777;font-size:12px;',
  footer: 'margin-top:32px;color:#777;font-size:12px;',
  footerH: 'font-size:13px;margin:16px 0 4px;color:#555;',
};

/** 件名・HTML 本文・テキスト本文を作る。 */
export function renderDigest(file: CandidatesFile, sections: Section[]): { subject: string; html: string; text: string } {
  const count = sections.reduce((n, s) => n + s.items.length, 0);
  const subject = `技術記事ダイジェスト ${file.date}（${count}件）`;
  const footer = footerLines(file);

  const html: string[] = [
    '<!DOCTYPE html>',
    '<html lang="ja"><head><meta charset="utf-8"><title>' + escapeHtml(subject) + '</title></head>',
    `<body style="${STYLE.body}">`,
    `<h1 style="${STYLE.h1}">${escapeHtml(subject)}</h1>`,
  ];
  const text: string[] = [subject, ''];

  if (count === 0) {
    const allFailed = file.sourceCount > 0 && file.failures.length >= file.sourceCount;
    const message = allFailed ? ALL_FAILED_MESSAGE : EMPTY_MESSAGE;
    html.push(`<p>${message}</p>`);
    text.push(message, '');
  }
  for (const s of sections) {
    html.push(`<h2 style="${STYLE.h2}">${escapeHtml(s.heading)}</h2>`, `<ul style="${STYLE.ul}">`);
    text.push(`■ ${s.heading}`);
    for (const c of s.items) {
      html.push(
        `<li style="${STYLE.li}"><a href="${escapeHtml(c.url)}" style="${STYLE.a}">${escapeHtml(c.title)}</a><br><span style="${STYLE.meta}">${escapeHtml(meta(c))}</span></li>`,
      );
      text.push(`- ${c.title}（${meta(c)}）`, `  ${c.url}`);
    }
    html.push('</ul>');
    text.push('');
  }
  if (footer.length > 0) {
    html.push(`<div style="${STYLE.footer}">`);
    text.push('----');
    for (const b of footer) {
      html.push(`<p style="${STYLE.footerH}">${b.heading}</p>`, `<ul style="${STYLE.ul}">`, ...b.lines.map((l) => `<li>${escapeHtml(l)}</li>`), '</ul>');
      text.push(b.heading, ...b.lines.map((l) => `- ${l}`), '');
    }
    html.push('</div>');
  }
  html.push('</body></html>', '');

  return { subject, html: html.join('\n'), text: text.join('\n') };
}
