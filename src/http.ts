import type { Source, SourceFetchResult } from './types.ts';
import { parseSourceBody } from './parsers/index.ts';

export type FetchImpl = typeof fetch;

export const USER_AGENT = 'tech-digest/1.0';

export interface FetchSourceOptions {
  timeoutMs?: number;
  fetchImpl?: FetchImpl;
  qiitaToken?: string;
}

class TimeoutError extends Error {}

/** 1 情報源を取得して解析する。例外は投げず、失敗は ok: false で返す。 */
export async function fetchSource(source: Source, opts: FetchSourceOptions = {}): Promise<SourceFetchResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new TimeoutError('timeout')), opts.timeoutMs ?? 15_000);
  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: source.type === 'feed' ? 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' : 'application/json',
  };
  if (source.type === 'qiita_api' && opts.qiitaToken) headers['Authorization'] = `Bearer ${opts.qiitaToken}`;

  let body: string;
  try {
    const res = await fetchImpl(source.url, { headers, signal: controller.signal, redirect: 'follow' });
    if (!res.ok) return { source, ok: false, error: `HTTP ${res.status}` };
    body = await res.text();
  } catch (e) {
    if (controller.signal.aborted) return { source, ok: false, error: 'timeout' };
    return { source, ok: false, error: `network error: ${(e as Error).message}` };
  } finally {
    clearTimeout(timer);
  }

  try {
    const items = parseSourceBody(source.type, body);
    // フィードが空なら、壊れた・形式が変わったとみなす（更新停止の検知では見つけられないため）。
    // API は絞り込みの結果として空になりうるので失敗にしない。
    if (source.type === 'feed' && items.length === 0) return { source, ok: false, error: 'empty feed' };
    return { source, ok: true, items };
  } catch (e) {
    return { source, ok: false, error: `parse error: ${(e as Error).message}` };
  }
}
