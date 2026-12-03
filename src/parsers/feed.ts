import { XMLParser } from 'fast-xml-parser';
import type { Popularity, RawItem } from '../types.ts';
import { parseDate } from '../dates.ts';

export class FeedParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FeedParseError';
  }
}

const ARRAY_TAGS = new Set(['item', 'entry', 'link']);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => ARRAY_TAGS.has(name),
});

type Node = Record<string, unknown>;

/** 要素の文字列を取り出す。属性付きの要素は #text を見る。 */
function text(v: unknown): string {
  if (v == null) return '';
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') return text((v as Node)['#text']);
  return String(v);
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** CDATA の中に残った実体参照を文字に戻す。 */
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

function cleanTitle(v: unknown): string {
  return decodeEntities(text(v)).replace(/\s+/g, ' ').trim();
}

/** RSS の link（文字列）と Atom の link（href 属性）の両方から URL を選ぶ。 */
function pickLink(v: unknown): string {
  const links = Array.isArray(v) ? v : v == null ? [] : [v];
  let fallback = '';
  for (const l of links) {
    if (typeof l === 'string') {
      if (l.trim()) return l.trim();
      continue;
    }
    if (l && typeof l === 'object') {
      const node = l as Node;
      const href = typeof node['@_href'] === 'string' ? (node['@_href'] as string).trim() : '';
      const rel = node['@_rel'];
      if (href && (rel === undefined || rel === 'alternate')) return href;
      if (!fallback && href && rel !== 'self') fallback = href;
      if (!href && text(node).trim()) return text(node).trim();
    }
  }
  return fallback;
}

function popularityOf(item: Node): Popularity | null {
  const hatena = text(item['hatena:bookmarkcount']);
  if (/^\d+$/.test(hatena.trim())) return { kind: 'hatena', value: Number(hatena) };
  const points = /Points:\s*(\d+)/.exec(text(item['description']));
  if (points) return { kind: 'hn', value: Number(points[1]) };
  return null;
}

function toItems(nodes: unknown, dateKeys: string[]): RawItem[] {
  const list = Array.isArray(nodes) ? (nodes as Node[]) : [];
  const out: RawItem[] = [];
  for (const node of list) {
    const title = cleanTitle(node['title']);
    const url = pickLink(node['link']);
    if (!title || !url) continue;
    let publishedAt: string | null = null;
    for (const key of dateKeys) {
      publishedAt = parseDate(text(node[key]));
      if (publishedAt) break;
    }
    out.push({ title, url, publishedAt, popularity: popularityOf(node) });
  }
  return out;
}

/** RSS 2.0・RSS 1.0（RDF）・Atom を読む。フィードでなければ FeedParseError を投げる。 */
export function parseFeed(xml: string): RawItem[] {
  let doc: Node;
  try {
    doc = parser.parse(xml) as Node;
  } catch (e) {
    throw new FeedParseError(`XML として読めません: ${(e as Error).message}`);
  }
  const rss = doc['rss'] as Node | undefined;
  if (rss && typeof rss === 'object') {
    const channel = (rss['channel'] ?? {}) as Node;
    return toItems(channel['item'], ['pubDate', 'dc:date']);
  }
  const rdf = doc['rdf:RDF'] as Node | undefined;
  if (rdf && typeof rdf === 'object') {
    return toItems(rdf['item'], ['dc:date', 'pubDate']);
  }
  const feed = doc['feed'] as Node | undefined;
  if (feed && typeof feed === 'object') {
    return toItems(feed['entry'], ['published', 'updated']);
  }
  throw new FeedParseError('RSS・RDF・Atom のどれでもありません');
}
