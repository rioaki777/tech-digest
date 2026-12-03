import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { KnownStore } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export function emptyKnown(): KnownStore {
  return { version: 1, entries: {} };
}

function isKnownStore(v: unknown): v is KnownStore {
  if (v == null || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return o['version'] === 1 && o['entries'] != null && typeof o['entries'] === 'object' && !Array.isArray(o['entries']);
}

/**
 * known.json を読む。ファイルがなければ空を返す。
 * 壊れていれば known.json.broken-<時刻> に退避して空で続け、warning に理由を入れる。
 */
export async function readKnown(path: string): Promise<{ store: KnownStore; warning: string | null }> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { store: emptyKnown(), warning: null };
    throw e;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (isKnownStore(parsed)) return { store: parsed, warning: null };
  } catch {
    // 下で退避する
  }
  const backup = `${path}.broken-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  await rename(path, backup);
  return { store: emptyKnown(), warning: `known.json が壊れていたため ${backup} に退避し、空の記録で続けました` };
}

/** 一時ファイルに書いてから置き換える。 */
export async function writeKnown(path: string, store: KnownStore): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(store, null, 2) + '\n', 'utf8');
  await rename(tmp, path);
}

/** 取得した記事を記録する。初めての URL には firstSeen を付け、lastSeen は常に now にする。 */
export function recordSeen(store: KnownStore, urls: string[], now: Date): void {
  const iso = now.toISOString();
  for (const url of urls) {
    const entry = store.entries[url];
    if (entry) entry.lastSeen = iso;
    else store.entries[url] = { firstSeen: iso, lastSeen: iso, shownOn: null };
  }
}

/** メールに載せた記事に日付を記録する。 */
export function markShown(store: KnownStore, urls: string[], date: string, now: Date = new Date()): void {
  const iso = now.toISOString();
  for (const url of urls) {
    const entry = store.entries[url];
    if (entry) entry.shownOn = date;
    else store.entries[url] = { firstSeen: iso, lastSeen: iso, shownOn: date };
  }
}

/** 最後に見てから days 日を過ぎた記録を消す。 */
export function pruneKnown(store: KnownStore, now: Date, days = 30): void {
  const limit = now.getTime() - days * DAY_MS;
  for (const [url, entry] of Object.entries(store.entries)) {
    const last = Date.parse(entry.lastSeen);
    if (Number.isNaN(last) || last < limit) delete store.entries[url];
  }
}
