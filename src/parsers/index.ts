import type { RawItem, SourceType } from '../types.ts';
import { parseFeed } from './feed.ts';
import { parseDevtoApi, parseQiitaApi, parseZennApi } from './api.ts';

/** 情報源の type に合わせて本文を解析する。形が違えば FeedParseError を投げる。 */
export function parseSourceBody(type: SourceType, body: string): RawItem[] {
  switch (type) {
    case 'feed':
      return parseFeed(body);
    case 'zenn_api':
      return parseZennApi(body);
    case 'qiita_api':
      return parseQiitaApi(body);
    case 'devto_api':
      return parseDevtoApi(body);
  }
}
