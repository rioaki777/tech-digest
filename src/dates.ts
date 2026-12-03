/** 日時の文字列を ISO 8601（UTC）にする。読めなければ null。 */
export function parseDate(s: string | undefined | null): string | null {
  if (s == null) return null;
  const text = String(s).trim();
  if (text === '') return null;
  const t = Date.parse(text);
  if (Number.isNaN(t)) return null;
  return new Date(t).toISOString();
}

/** ローカル時刻の YYYY-MM-DD。 */
export function localDate(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
