# tech-digest 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 技術記事のフィードを毎朝集め、Claude が約 30 件を選び、メールの件名・HTML 本文・テキスト本文を書き出す Claude Code スキルを作る。

**Architecture:** TypeScript のスクリプトが 2 つある。`fetch` は全情報源を取得して候補一覧を書き、`render` は Claude の選択結果（`selection.json`）から件名と本文を作る。この 2 つのあいだで Claude が候補を選ぶ。手順は `SKILL.md` に書く。スキルのフォルダはリポジトリへのリンクで、同じフォルダの起動用スクリプト `run.mjs` がリンクの実体からリポジトリのルートを割り出す。

**Tech Stack:** Node.js 22.18 以上（型除去で `.ts` を直接実行。tsx は使わない）、`node:test`、`fast-xml-parser` ^5、`yaml` ^2、`typescript` ^7（型検査だけ）、`@types/node`

**Spec:** `docs/superpowers/specs/2026-12-03-tech-digest-design.md`

## Global Constraints

- Node.js `>=22.18`。`.ts` は Node.js の型除去で直接実行する。enum、parameter properties、namespace は使わない。import には `.ts` の拡張子を付け、型は `import type` で読む
- 実行時の依存は `fast-xml-parser` と `yaml` だけにする
- Windows・macOS・Linux のどれでも動くこと。パスは `node:path` で組み立てる
- 1 情報源あたりのタイムアウトは 15 秒
- User-Agent は `tech-digest/1.0` にする。利用者の名前やメールアドレスを入れない
- 新しさの判定: 通常は 48 時間。`freshness: first_seen` の情報源は初めて見てから 48 時間以内で、かつ公開から 7 日以内
- 候補の上限 600 件。超えたら `always_include` を優先し、残りは人気度、公開日時の新しい順
- `stale_days` の既定値は 30
- `known.json` の記録は最後に見てから 30 日を過ぎたら消す
- 選ぶ件数は約 30 件。`always_include` 以外は多くても 40 件
- 件名: `技術記事ダイジェスト YYYY-MM-DD（N件）`
- 見出しは `interests.md` に置き、コードには書かない
- `state/` と `out/` は git 管理外
- tech-digest は `git pull` を行わない

## Review Focus

1. 公開日時のない記事（Google Developers Blog）は、記録を消したあとに新着として再び載ってはいけない。記録は「最後に見た日時」で消す（Task 4 にテストあり）
2. 同じ日にスキルを再実行したら、同じ記事が候補に残るべきである。送信に失敗したときにやり直せるようにするため、今日載せた記事は除かない（Task 5 にテストあり）
3. タイトルの `&amp;`、CDATA、`<` は、フィードから読むときに文字に戻し、HTML に書くときにエスケープする（Task 2 と Task 7 にテストあり）
4. HTTP 200 で HTML のエラーページを返す情報源があっても、処理を止めない。その情報源は取得失敗として記録する（Task 6 にテストあり）
5. Atom の `<link>` が複数ある（`rel="self"` と `rel="alternate"`）場合は、alternate の URL を使う。日時の文字列が読めない場合は、公開日時なしとして扱う（Task 2 にテストあり）

---

## ファイル構成

```
package.json / tsconfig.json / .gitignore
src/
  types.ts            共通の型
  url.ts              URL の正規化
  dates.ts            日時の解析、ローカル日付
  parsers/feed.ts     RSS 2.0・RSS 1.0（RDF）・Atom
  parsers/api.ts      Zenn・Qiita・dev.to の JSON
  parsers/index.ts    type ごとの振り分け
  config.ts           sources.yaml の読み込みと検証
  known.ts            state/known.json
  candidates.ts       候補の絞り込み、重複除去、上限、更新停止の検知
  format.ts           人気度の表示、Claude に渡す候補一覧のテキスト
  http.ts             1 情報源の取得
  paths.ts            ファイルの場所
  render.ts           選択の検証、件名と本文の生成
  cli/fetch.ts        fetch のコマンド
  cli/render.ts       render のコマンド
config/sources.yaml
skill/tech-digest/SKILL.md / interests.md / run.mjs
test/*.test.ts、test/fixtures/
install.sh / install.ps1 / README.md
```

テストは `node --test "test/**/*.test.ts"` で実行する（`npm test`）。型検査は `npx tsc --noEmit`（`npm run typecheck`）。

---

### Task 1: プロジェクトの初期設定、共通の型、URL の正規化、日時

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `src/types.ts`, `src/url.ts`, `src/dates.ts`
- Test: `test/url.test.ts`, `test/dates.test.ts`

**Interfaces:**
- Produces（`src/types.ts`）:

```ts
export type SourceType = 'feed' | 'zenn_api' | 'qiita_api' | 'devto_api';
export type Category = 'official' | 'aggregator_jp' | 'company_jp' | 'community_en' | 'blog_en';
export type Freshness = 'published' | 'first_seen';
export interface Source {
  id: string; name: string; type: SourceType; url: string; category: Category;
  alwaysInclude: boolean; includeTitle: RegExp | null; excludeTitle: RegExp | null;
  freshness: Freshness; staleDays: number; enabled: boolean;
}
export type PopularityKind = 'hatena' | 'hn' | 'zenn' | 'qiita' | 'devto';
export interface Popularity { kind: PopularityKind; value: number }
export interface RawItem { title: string; url: string; publishedAt: string | null; popularity: Popularity | null } // publishedAt は ISO 8601
export type SourceFetchResult =
  | { source: Source; ok: true; items: RawItem[] }
  | { source: Source; ok: false; error: string };
export interface Candidate {
  id: string; title: string; url: string; sourceId: string; sourceName: string; category: Category;
  publishedAt: string | null; popularity: Popularity | null; alwaysInclude: boolean;
}
export interface SourceFailure { sourceId: string; sourceName: string; error: string }
export interface StaleSource { sourceId: string; sourceName: string; latestPublishedAt: string }
export interface CandidatesFile { date: string; generatedAt: string; candidates: Candidate[]; failures: SourceFailure[]; stale: StaleSource[] }
export interface KnownEntry { firstSeen: string; lastSeen: string; shownOn: string | null } // shownOn は YYYY-MM-DD
export interface KnownStore { version: 1; entries: Record<string, KnownEntry> } // キーは normalizeUrl の結果
```

- Produces: `normalizeUrl(url: string): string`（`src/url.ts`）、`parseDate(s: string | undefined | null): string | null`、`localDate(now: Date): string`（`src/dates.ts`）

- [ ] **Step 1: `package.json` と `tsconfig.json` と `.gitignore` を作る**

`package.json`: `"type": "module"`、`"engines": {"node": ">=22.18"}`、`"private": true`、scripts は `"test": "node --test \"test/**/*.test.ts\""` と `"typecheck": "tsc --noEmit"`。dependencies は `fast-xml-parser` ^5.12.1 と `yaml` ^2.9.1。devDependencies は `typescript` ^7.0.2 と `@types/node` ^26。
`tsconfig.json`: `strict`、`module`/`moduleResolution` は `nodenext`、`target` は `es2023`、`noEmit`、`allowImportingTsExtensions`、`verbatimModuleSyntax`、`erasableSyntaxOnly`。`include` は `src`, `test`。
`.gitignore`: `node_modules/`、`state/`、`out/`。
`npm install` を実行する。

- [ ] **Step 2: 失敗するテストを書く**

```ts
// test/url.test.ts
test('normalizeUrl は追跡用パラメータ・末尾スラッシュ・http/https・ハッシュの違いを無視する', () => {
  assert.equal(normalizeUrl('http://Example.com/a/?utm_source=x&id=3#top'), 'https://example.com/a?id=3');
  assert.equal(normalizeUrl('https://example.com/a'), normalizeUrl('https://example.com/a/'));
  assert.equal(normalizeUrl('https://example.com/?fbclid=1&gclid=2'), 'https://example.com/');
});
test('normalizeUrl は URL でない文字列をそのまま返す', () => {
  assert.equal(normalizeUrl('not a url'), 'not a url');
});
// test/dates.test.ts
test('parseDate は RFC 822 と ISO 8601 を ISO にし、読めなければ null', () => {
  assert.equal(parseDate('Wed, 02 Dec 2026 10:00:00 +0900'), '2026-12-02T01:00:00.000Z');
  assert.equal(parseDate('2026-12-02T01:00:00Z'), '2026-12-02T01:00:00.000Z');
  assert.equal(parseDate('昨日'), null);
  assert.equal(parseDate(undefined), null);
});
test('localDate はローカル時刻の YYYY-MM-DD を返す', () => {
  assert.equal(localDate(new Date(2026, 11, 3, 6, 0)), '2026-12-03');
});
```

- [ ] **Step 3: `npm test` を実行して失敗を確かめる**

Expected: FAIL（モジュールが見つからない）

- [ ] **Step 4: `src/types.ts`、`normalizeUrl`、`parseDate`、`localDate` を実装する**

`normalizeUrl` は `URL` で解析し、ホストを小文字にし、`http:` を `https:` にする。`utm_` で始まる名前と `fbclid`、`gclid` のパラメータを消し、ハッシュを外す。パスが `/` でなければ末尾の `/` を外す。

- [ ] **Step 5: `npm test` と `npm run typecheck` が通ることを確かめる**

- [ ] **Step 6: コミット**

```bash
git add package.json package-lock.json tsconfig.json .gitignore src test
git commit -m "feat: プロジェクトの初期設定、URL の正規化、日時の解析を追加"
```

---

### Task 2: フィードの解析（RSS 2.0・RDF・Atom）

**Files:**
- Create: `src/parsers/feed.ts`
- Test: `test/feed.test.ts`、`test/fixtures/rss2.xml`、`test/fixtures/hatena.rdf`、`test/fixtures/atom.xml`、`test/fixtures/hnrss.xml`

**Interfaces:**
- Consumes: `RawItem`, `Popularity`（Task 1）、`parseDate`（Task 1）
- Produces: `parseFeed(xml: string): RawItem[]`、`class FeedParseError extends Error`

fast-xml-parser の `XMLParser` を `ignoreAttributes: false`、`processEntities: true`、`htmlEntities: true` で使う。`item` と `entry` は常に配列として扱う（`isArray` オプション）。

- [ ] **Step 1: フィクスチャと失敗するテストを書く**

フィクスチャは手で書いた小さな XML にする（各 2〜3 件）。

```ts
test('RSS 2.0 を読む。CDATA と実体参照を文字に戻す', () => {
  const items = parseFeed(read('rss2.xml'));
  assert.equal(items[0].title, 'Rails & Hotwire <入門>');  // XML 上は <![CDATA[...]]> と &amp;
  assert.equal(items[0].url, 'https://example.com/posts/1');
  assert.equal(items[0].publishedAt, '2026-12-02T01:00:00.000Z');
  assert.equal(items[0].popularity, null);
});
test('はてなの RDF から hatena:bookmarkcount を人気度として読む', () => {
  const items = parseFeed(read('hatena.rdf'));
  assert.deepEqual(items[0].popularity, { kind: 'hatena', value: 120 });
  assert.equal(items[0].publishedAt, '2026-12-02T03:00:00.000Z'); // dc:date
});
test('Atom は rel=alternate のリンクを使い、published がなければ updated を使う', () => {
  const items = parseFeed(read('atom.xml'));  // 1 件目は <link rel="self"> が先、<link rel="alternate"> が後
  assert.equal(items[0].url, 'https://github.com/anthropics/claude-code/releases/tag/v2.1.0');
  assert.equal(items[1].publishedAt, '2026-12-01T00:00:00.000Z'); // updated だけの entry
});
test('hnrss の description から Points を人気度として読む', () => {
  const items = parseFeed(read('hnrss.xml'));  // <description> に "Points: 491" と "# Comments: 110"
  assert.deepEqual(items[0].popularity, { kind: 'hn', value: 491 });
});
test('読めない日時は null にし、タイトルか URL がない項目は捨てる', () => {
  const xml = '<rss><channel><item><title>A</title><link>https://a.example/</link><pubDate>不明</pubDate></item><item><title>B</title></item></channel></rss>';
  const items = parseFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].publishedAt, null);
});
test('フィードでない文書は FeedParseError を投げる', () => {
  assert.throws(() => parseFeed('<!DOCTYPE html><html><body>Error</body></html>'), FeedParseError);
});
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめる**

- [ ] **Step 3: `parseFeed` を実装する**

ルートが `rss`、`rdf:RDF`、`feed` のどれでもなければ `FeedParseError` を投げる。日時は RSS 2.0 は `pubDate`、RDF は `dc:date`、Atom は `published` か `updated` から取る。タイトルの前後の空白を取り除き、連続する空白を 1 つにまとめる。

- [ ] **Step 4: `npm test` が通ることを確かめる**

- [ ] **Step 5: コミット**

```bash
git add src/parsers/feed.ts test/feed.test.ts test/fixtures
git commit -m "feat: RSS・RDF・Atom の解析を追加"
```

---

### Task 3: API の解析と振り分け、情報源の設定

**Files:**
- Create: `src/parsers/api.ts`, `src/parsers/index.ts`, `src/config.ts`, `config/sources.yaml`
- Test: `test/api.test.ts`, `test/config.test.ts`

**Interfaces:**
- Consumes: `parseFeed`（Task 2）、`Source`, `RawItem`（Task 1）
- Produces: `parseZennApi(body: string): RawItem[]`、`parseQiitaApi(body: string): RawItem[]`、`parseDevtoApi(body: string): RawItem[]`、`parseSourceBody(type: SourceType, body: string): RawItem[]`（形が違えば `FeedParseError`）、`loadSources(yamlText: string): Source[]`、`readSources(path: string): Promise<Source[]>`、`class ConfigError extends Error`

API の項目の対応:

| type | 配列 | title | url | publishedAt | popularity |
|---|---|---|---|---|---|
| zenn_api | `articles` | `title` | `'https://zenn.dev' + path` | `published_at` | `{kind:'zenn', value: liked_count}` |
| qiita_api | ルート | `title` | `url` | `created_at` | `{kind:'qiita', value: stocks_count}` |
| devto_api | ルート | `title` | `url` | `published_at` | `{kind:'devto', value: positive_reactions_count}` |

`sources.yaml` のキーは snake_case（`always_include`, `include_title`, `exclude_title`, `freshness`, `stale_days`, `enabled`）で、`loadSources` が camelCase の `Source` に変える。正規表現は大文字と小文字を区別しない（`i` フラグ）。

- [ ] **Step 1: 失敗するテストを書く**

```ts
test('parseZennApi は path を絶対 URL にし、liked_count を人気度にする', () => {
  const body = JSON.stringify({ articles: [{ title: 'T', path: '/u/articles/x', published_at: '2026-12-02T10:00:00+09:00', liked_count: 50 }] });
  assert.deepEqual(parseZennApi(body), [{ title: 'T', url: 'https://zenn.dev/u/articles/x', publishedAt: '2026-12-02T01:00:00.000Z', popularity: { kind: 'zenn', value: 50 } }]);
});
test('parseQiitaApi と parseDevtoApi は人気度を読む', () => { /* stocks_count: 8 → {kind:'qiita',value:8}、positive_reactions_count: 30 → {kind:'devto',value:30} */ });
test('JSON でない本文や想定と違う形は FeedParseError', () => {
  assert.throws(() => parseSourceBody('zenn_api', '<html>'), FeedParseError);
  assert.throws(() => parseSourceBody('qiita_api', '{"message":"rate limit"}'), FeedParseError);
});
test('loadSources は既定値を埋める', () => {
  const [s] = loadSources('- {id: a, name: A, type: feed, url: "https://a.example/feed", category: official}');
  assert.equal(s.alwaysInclude, false); assert.equal(s.freshness, 'published');
  assert.equal(s.staleDays, 30); assert.equal(s.enabled, true); assert.equal(s.includeTitle, null);
});
test('loadSources は exclude_title を大文字小文字を区別しない正規表現にする', () => {
  const [s] = loadSources('- {id: a, name: A, type: feed, url: "https://a.example", category: official, exclude_title: alpha}');
  assert.ok(s.excludeTitle!.test('v1.0.0-ALPHA.1'));
});
test('loadSources は id の重複、未知の type・category・freshness、URL の欠落を ConfigError にし、メッセージに id を入れる', () => { /* 各ケースで assert.throws(..., /id: a/) */ });
test('config/sources.yaml を読める。id が一意で、Claude Code releases が always_include', async () => {
  const sources = await readSources('config/sources.yaml');
  assert.ok(sources.length >= 60);
  assert.equal(sources.find((s) => s.id === 'claude-code-releases')?.alwaysInclude, true);
});
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめる**

- [ ] **Step 3: API の解析、`parseSourceBody`、`loadSources`、`readSources` を実装する**

- [ ] **Step 4: `config/sources.yaml` を書く**

設計書「9. 情報源リスト」の全件を入れる。次の値は設計書のとおりにする。
- `always_include: true`: claude-code-releases、claude-blog、anthropic-news、anthropic-engineering
- `exclude_title: alpha`: OpenAI Codex releases
- `include_title`: DevelopersIO に `Claude|Anthropic|AI|LLM|MCP|TypeScript|Rails|React|Next\.js|エージェント`
- `freshness: first_seen`: はてブの 4 件、Zenn API の 2 件、Qiita API の 3 件、dev.to API、Hacker News の 2 件
- `stale_days: 180`: TypeScript ブログ、React ブログ、Rails at Scale、Next.js ブログ、Claude Code Action などの更新がまれな情報源。週刊のニュースレターは 14
- Qiita API の URL は `https://qiita.com/api/v2/items?query=tag%3ARails+stocks%3A%3E3&per_page=20` の形で、3 件それぞれに完全な URL を書く
- 各項目の上にコメントで日本語名を書く

- [ ] **Step 5: `npm test` と `npm run typecheck` が通ることを確かめる**

- [ ] **Step 6: コミット**

```bash
git add src/parsers src/config.ts config/sources.yaml test
git commit -m "feat: API の解析と情報源の設定を追加"
```

---

### Task 4: 既知の記事の記録（`known.json`）

**Files:**
- Create: `src/known.ts`
- Test: `test/known.test.ts`

**Interfaces:**
- Consumes: `KnownStore`, `KnownEntry`（Task 1）
- Produces: `emptyKnown(): KnownStore`、`readKnown(path: string): Promise<{ store: KnownStore; warning: string | null }>`、`writeKnown(path: string, store: KnownStore): Promise<void>`、`recordSeen(store: KnownStore, urls: string[], now: Date): void`、`markShown(store: KnownStore, urls: string[], date: string): void`、`pruneKnown(store: KnownStore, now: Date, days?: number): void`（既定 30）

URL はすべて正規化済みのものを渡す（呼ぶ側の責任）。

- [ ] **Step 1: 失敗するテストを書く**

```ts
test('recordSeen は初めての URL に firstSeen を付け、既知の URL は lastSeen だけ更新する', () => {
  const s = emptyKnown();
  recordSeen(s, ['https://a.example/1'], new Date('2026-12-01T00:00:00Z'));
  recordSeen(s, ['https://a.example/1'], new Date('2026-12-03T00:00:00Z'));
  assert.deepEqual(s.entries['https://a.example/1'], { firstSeen: '2026-12-01T00:00:00.000Z', lastSeen: '2026-12-03T00:00:00.000Z', shownOn: null });
});
test('pruneKnown は lastSeen が 30 日より前の記録だけ消す（firstSeen が古くても、今も見えている記事は残す）', () => {
  // firstSeen 60 日前・lastSeen 1 日前 → 残る。lastSeen 31 日前 → 消える
});
test('markShown は shownOn を設定し、未知の URL なら記録を作る', () => { /* ... */ });
test('readKnown はファイルがなければ空を返し、warning は null', async () => { /* 一時ディレクトリで */ });
test('readKnown は壊れた JSON を known.json.broken-<時刻> に退避して空で続け、warning を返す', async () => { /* ... */ });
test('writeKnown は一時ファイルに書いてから置き換える。親フォルダがなければ作る', async () => { /* 書いたあと readKnown で同じ内容が返る */ });
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめる**

- [ ] **Step 3: 実装する**

- [ ] **Step 4: `npm test` が通ることを確かめる**

- [ ] **Step 5: コミット**

```bash
git add src/known.ts test/known.test.ts
git commit -m "feat: 既知の記事の記録を追加"
```

---

### Task 5: 候補の絞り込みと、Claude に渡す一覧のテキスト

**Files:**
- Create: `src/candidates.ts`, `src/format.ts`
- Test: `test/candidates.test.ts`, `test/format.test.ts`

**Interfaces:**
- Consumes: `SourceFetchResult`, `KnownStore`, `Candidate`, `CandidatesFile`（Task 1）、`normalizeUrl`（Task 1）
- Produces:
  - `buildCandidates(results: SourceFetchResult[], known: KnownStore, now: Date, today: string, opts?: { windowHours?: number; maxAgeDays?: number; cap?: number }): Pick<CandidatesFile, 'candidates' | 'failures' | 'stale'>`（既定は 48、7、600）
  - `formatPopularity(p: Popularity): string`
  - `formatCandidatesText(file: CandidatesFile): string`

`buildCandidates` の処理（この順）:
1. `ok: false` の結果は `failures` に入れる。
2. タイトルに `includeTitle` が一致しない項目、`excludeTitle` が一致する項目を捨てる。
3. URL を正規化する。`known` の記録で `shownOn` があり、`shownOn < today` の項目を捨てる（今日載せた項目は残す。Review Focus 2）。
4. 新しさを判定する。`firstSeen` は `known` の記録の値を使い、記録がなければ `now` とする。
   - `freshness: 'published'`: `publishedAt` があれば `now - publishedAt <= windowHours`、なければ `now - firstSeen <= windowHours`
   - `freshness: 'first_seen'`: `now - firstSeen <= windowHours`、かつ `publishedAt` がないか `now - publishedAt <= maxAgeDays`
5. 正規化した URL が同じ項目は 1 つにする。`alwaysInclude` の情報源の項目を優先し、次に人気度のある項目、同じならば先に出た項目を残す。
6. 件数が `cap` を超えたら、`alwaysInclude` → 人気度の値の大きい順（人気度なしは最後）→ `publishedAt` の新しい順で並べて先頭から `cap` 件を残す。超えなければ並べ替えない。
7. `id` を `c1`, `c2`, … の順に振る。
8. `ok: true` の情報源のうち、日時のある項目が 1 件以上あり、その最新の `publishedAt` が `now - staleDays` より古いものを `stale` に入れる。手順 2〜4 で捨てる前の項目で判定する。

`formatPopularity`: hatena → `123 users`、hn → `340pt`、zenn → `50 いいね`、qiita → `8 ストック`、devto → `30 reactions`。

`formatCandidatesText` は 1 候補 1 行で、URL を含めない。Claude が読むトークンを減らすためである。

```
c1	[official] Claude Code releases	v2.1.0	(always)
c2	[aggregator_jp] はてブ	Rails 8.1 の新機能まとめ	123 users
```

列は `id`、`[category] sourceName`、`title`、人気度か `(always)` か空。先頭に件数の行を置く。

- [ ] **Step 1: 失敗するテストを書く**

テスト用に `makeSource(overrides)` と `item(title, url, publishedAt, popularity?)` の小さな関数をテストファイルに置く。`now = 2026-12-03T00:00:00Z`、`today = '2026-12-03'`。

```ts
test('published の情報源は公開から 48 時間以内だけ残す', () => { /* 47h 前 → 残る、49h 前 → 捨てる */ });
test('公開日時のない項目は firstSeen で判定し、記録がなければ新着とみなす', () => { /* 記録なし → 残る、firstSeen 3 日前 → 捨てる */ });
test('first_seen の情報源は公開から 3 日経っていても初めて見たのが今日なら残し、公開から 8 日なら捨てる', () => { /* ... */ });
test('以前の日に載せた記事は捨て、今日載せた記事は残す', () => { /* shownOn '2026-12-02' → 捨てる、'2026-12-03' → 残る */ });
test('include_title と exclude_title を適用する', () => { /* ... */ });
test('同じ記事は 1 つにまとめ、always_include の情報源、人気度のある項目の順で優先する', () => {
  // はてブ（人気度 120）と Zenn フィード（人気度なし）が同じ URL（末尾スラッシュ違い）→ はてブの 1 件だけ残る
});
test('cap を超えたら always_include を残し、人気度の高い順に切る', () => { /* cap: 3 で確かめる */ });
test('取得に失敗した情報源は failures に入る', () => { /* {sourceId, sourceName, error} */ });
test('最新の記事が stale_days より古い情報源は stale に入る。日時のある項目がなければ入らない', () => { /* ... */ });
test('id は c1 から順に振られる', () => { /* ... */ });
// test/format.test.ts
test('formatCandidatesText は 1 候補 1 行で URL を含まない', () => { /* 期待値の文字列と一致、'https://' を含まない */ });
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめる**

- [ ] **Step 3: 実装する**

- [ ] **Step 4: `npm test` が通ることを確かめる**

- [ ] **Step 5: コミット**

```bash
git add src/candidates.ts src/format.ts test
git commit -m "feat: 候補の絞り込みと候補一覧のテキストを追加"
```

---

### Task 6: 取得とコマンド `fetch`

**Files:**
- Create: `src/http.ts`, `src/paths.ts`, `src/cli/fetch.ts`
- Test: `test/http.test.ts`, `test/cli-fetch.test.ts`

**Interfaces:**
- Consumes: `parseSourceBody`, `readSources`（Task 3）、`readKnown`, `writeKnown`, `recordSeen`, `pruneKnown`（Task 4）、`buildCandidates`, `formatCandidatesText`（Task 5）、`normalizeUrl`, `localDate`（Task 1）
- Produces:
  - `type FetchImpl = typeof fetch`
  - `fetchSource(source: Source, opts?: { timeoutMs?: number; fetchImpl?: FetchImpl; qiitaToken?: string }): Promise<SourceFetchResult>`（既定 15000 ms。例外を投げない）
  - `resolvePaths(root: string, date: string): { sources: string; known: string; outDir: string; candidatesJson: string; candidatesTxt: string; selectionJson: string; subjectTxt: string; bodyHtml: string; bodyTxt: string }`（`state/known.json`、`out/<date>/…`）
  - `repoRoot(): string`（`src/paths.ts` の場所から 1 つ上）
  - `runFetch(opts: { root: string; now: Date; fetchImpl?: FetchImpl; env?: Record<string, string | undefined> }): Promise<FetchSummary>`
  - `interface FetchSummary { date: string; candidatesJson: string; candidatesTxt: string; selectionJson: string; candidateCount: number; failureCount: number; staleCount: number; warnings: string[] }`
  - コマンド: `node src/cli/fetch.ts [--date YYYY-MM-DD]`。`FetchSummary` を JSON で標準出力に書き、終了コード 0。設定ファイルが壊れているときだけ終了コード 1

`fetchSource` のエラー文字列は `timeout`、`HTTP 404`（数字は実際の値）、`parse error: <メッセージ>`、`network error: <メッセージ>` の 4 種類。Qiita API には `qiitaToken`（環境変数 `QIITA_TOKEN`）があるときだけ `Authorization: Bearer` を付ける。

`runFetch` の手順: 有効な情報源をすべて並列に `fetchSource` する → `ok` の全項目の正規化 URL を `recordSeen` する → `buildCandidates` → `pruneKnown` → `writeKnown` → `candidates.json` と `candidates.txt` を書く。`--date` は `out/` のフォルダ名と `today` に使い、指定がなければ `localDate(now)`。

- [ ] **Step 1: 失敗するテストを書く**

`fetchImpl` に偽の関数を渡し、ネットワークに出ない。

```ts
test('fetchSource は 200 のフィードを解析する', async () => { /* ok: true、items.length が一致 */ });
test('fetchSource は 404 を HTTP 404 として返す', async () => { /* ok: false, error: 'HTTP 404' */ });
test('fetchSource は 200 で HTML を返した情報源を parse error にする', async () => { /* error が 'parse error:' で始まる */ });
test('fetchSource は timeoutMs を過ぎたら timeout を返す', async () => { /* signal で中断される偽の fetch、timeoutMs: 50 */ });
test('fetchSource は User-Agent を送り、QIITA_TOKEN があれば qiita_api にだけ Authorization を付ける', async () => { /* 偽の fetch が受け取った headers を見る */ });
test('runFetch は candidates.json と candidates.txt と state/known.json を書く', async () => {
  // 一時ディレクトリに config/sources.yaml（2 情報源）を置き、1 つは成功、1 つは 500
  // → candidates.json の failures が 1 件、known.json に成功した項目の URL がある、FetchSummary の件数が一致
});
test('runFetch を同じ日に 2 回実行しても firstSeen は変わらない', async () => { /* ... */ });
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめる**

- [ ] **Step 3: 実装する**

`src/cli/fetch.ts` は `runFetch` を export し、直接実行されたとき（`import.meta.filename === process.argv[1]` を `path.resolve` で比べる）だけ `main` を動かす。`main` は `process.argv` から `--date` を読み、`root` には `repoRoot()` を使う。

- [ ] **Step 4: `npm test` と `npm run typecheck` が通ることを確かめる**

- [ ] **Step 5: 実際の情報源で動かす**

Run: `node src/cli/fetch.ts`
Expected: JSON が出力され、`candidateCount` が 1 以上、`failureCount` が情報源の数の 1 割未満。`out/<今日>/candidates.txt` を開き、タイトルが文字化けしていないことを目で確かめる。失敗した情報源は URL を直すか、理由を書いて `enabled: false` にする。

- [ ] **Step 6: コミット**

```bash
git add src/http.ts src/paths.ts src/cli/fetch.ts test config/sources.yaml
git commit -m "feat: 情報源の取得と fetch コマンドを追加"
```

---

### Task 7: 選択の検証、本文の生成、コマンド `render`

**Files:**
- Create: `src/render.ts`, `src/cli/render.ts`
- Test: `test/render.test.ts`, `test/cli-render.test.ts`

**Interfaces:**
- Consumes: `CandidatesFile`, `Candidate`（Task 1）、`formatPopularity`（Task 5）、`resolvePaths`, `repoRoot`（Task 6）、`readKnown`, `writeKnown`, `markShown`（Task 4）、`normalizeUrl`（Task 1）
- Produces:
  - `interface Section { heading: string; items: Candidate[] }`
  - `validateSelection(selection: unknown, file: CandidatesFile): { ok: true; sections: Section[] } | { ok: false; errors: string[] }`
  - `renderDigest(file: CandidatesFile, sections: Section[]): { subject: string; html: string; text: string }`
  - `runRender(opts: { root: string; now: Date; date?: string }): Promise<RenderResult>`
  - `type RenderResult = { ok: true; subject: string; subjectTxt: string; bodyHtml: string; bodyTxt: string; count: number; failureCount: number; staleCount: number } | { ok: false; errors: string[] }`
  - コマンド: `node src/cli/render.ts [--date YYYY-MM-DD]`。成功なら `RenderResult` を JSON で出力して終了コード 0、検証エラーなら `errors` を出力して終了コード 2

`selection.json` の形は `{"sections": [{"heading": "公式・リリース", "ids": ["c1", "c4"]}]}`。`validateSelection` がエラーにするもの:
- 形が違う（`sections` が配列でない、`heading` が空、`ids` が文字列の配列でない）
- 存在しない id（エラー文に id を入れる）
- 2 回以上出てくる id
- 選ばれていない `alwaysInclude` の候補（エラー文に id とタイトルを入れる）
- `alwaysInclude` 以外が 40 件を超える

`ids` が空の見出しはエラーにせず出力から外す。

本文:
- 件名: `技術記事ダイジェスト ${date}（${件数}件）`
- HTML: `<!DOCTYPE html>` で始まり、`<style>` と外部 CSS を使わない。見出しは `<h2 style="…">`、記事は `<li>` の中に `<a href="URL">タイトル</a>` と、小さな字の `sourceName · formatPopularity`（人気度がなければ sourceName だけ）。タイトルと URL は HTML エスケープする
- テキスト: 見出しは `■ 見出し`、記事は `- タイトル（sourceName · 人気度）` の次の行に `  URL`
- 末尾の欄: `failures` があれば「取得できなかった情報源」として `sourceName: error` を並べる。`stale` があれば「更新が止まっている可能性のある情報源」として `sourceName（最新: YYYY-MM-DD）` を並べる。どちらもなければ欄を出さない
- 0 件のとき: 本文は「本日の新着記事はありませんでした。」と末尾の欄だけ

`runRender` は、検証に成功し 3 つのファイルを書いたあとでだけ、選んだ候補の正規化 URL を `markShown(store, urls, date)` で記録して `writeKnown` する。

- [ ] **Step 1: 失敗するテストを書く**

```ts
test('validateSelection は存在しない id と重複 id をエラーにする', () => { /* errors に 'c99' を含む */ });
test('validateSelection は選ばれていない always_include の候補をエラーにする', () => { /* errors に id とタイトル */ });
test('validateSelection は always_include 以外が 41 件ならエラー、40 件なら成功', () => { /* ... */ });
test('validateSelection は ids が空の見出しを外す', () => { /* ... */ });
test('renderDigest の件名は件数を含む', () => {
  assert.equal(renderDigest(file, sections).subject, '技術記事ダイジェスト 2026-12-03（3件）');
});
test('renderDigest はタイトルと URL を HTML エスケープし、<style> を使わない', () => {
  // title: 'A & B <script>' → html に 'A &amp; B &lt;script&gt;' を含み '<script>' を含まない、'<style' を含まない
});
test('renderDigest は failures と stale を末尾に出し、なければ欄を出さない', () => { /* ... */ });
test('renderDigest は 0 件の日も本文を作る', () => { /* subject に（0件）、本文に「本日の新着記事はありませんでした。」 */ });
test('runRender は成功したときだけ shownOn を記録する', async () => {
  // 不正な selection.json → ok: false、known.json の shownOn は null のまま
  // 正しい selection.json → 3 ファイルができ、選んだ URL の shownOn が '2026-12-03'
});
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめる**

- [ ] **Step 3: 実装する**

- [ ] **Step 4: `npm test` と `npm run typecheck` が通ることを確かめる**

- [ ] **Step 5: コミット**

```bash
git add src/render.ts src/cli/render.ts test
git commit -m "feat: 選択の検証、本文の生成、render コマンドを追加"
```

---

### Task 8: スキル本体と起動用スクリプト

**Files:**
- Create: `skill/tech-digest/run.mjs`, `skill/tech-digest/SKILL.md`, `skill/tech-digest/interests.md`
- Test: `test/run-mjs.test.ts`

**Interfaces:**
- Consumes: `src/cli/fetch.ts`, `src/cli/render.ts`（Task 6、7）
- Produces: `node <スキルのフォルダ>/run.mjs <fetch|render> [--date YYYY-MM-DD]`。`fs.realpathSync` で自分のフォルダの実体を求め、その 2 つ上をリポジトリのルートとして `src/cli/<コマンド>.ts` を子プロセス（`process.execPath`）で実行する。引数、標準出力、終了コードはそのまま引き継ぐ。未知のコマンドなら使い方を出して終了コード 1

- [ ] **Step 1: 失敗するテストを書く**

```ts
test('run.mjs はリンク経由で呼んでもリポジトリのルートを見つける', () => {
  // 一時ディレクトリに skill/tech-digest へのリンクを作る（Windows は fs.symlinkSync(target, link, 'junction')、ほかは 'dir'）
  // spawnSync(process.execPath, [join(link, 'run.mjs'), 'unknown']) → 終了コード 1、stderr に 'fetch' と 'render' を含む使い方
  // spawnSync(process.execPath, [join(link, 'run.mjs'), 'render', '--date', '1999-01-01']) → 終了コード 1 か 2（ファイルがない旨）。'Cannot find module' を含まない
});
```

- [ ] **Step 2: `npm test` を実行して失敗を確かめ、`run.mjs` を実装し、通ることを確かめる**

- [ ] **Step 3: `interests.md` を書く**

設計書 7.3 の初期内容と、7.4 の 5 つの見出しを、利用者が自分で編集する前提の平易な Markdown で書く。見出しは `## 見出し` の節に番号付きで並べ、「この順でメールに出す」と書く。

- [ ] **Step 4: `SKILL.md` を書く**

frontmatter の `name` は `tech-digest`。`description` は「技術記事のダイジェストを作る。毎朝の定期実行で使う。メール送信は含まない」という趣旨にする。本文の手順:
1. `node <このスキルのフォルダ>/run.mjs fetch` を実行し、出力の JSON から `candidatesTxt` と `selectionJson` のパスを読む
2. 同じフォルダの `interests.md` を読む
3. `candidatesTxt` を最後まで読む（長ければ分けて読む）
4. 選び方（設計書 7.4）: `(always)` の候補はすべて選ぶ。合計を約 30 件、`always_include` 以外を多くても 40 件にする。人気度は参考にするだけで、それだけで決めない。同じ話題が重なったら、一次情報か人気度の高いほうを残す。見出しは `interests.md` の順で、0 件の見出しは書かない
5. `selectionJson` のパスに `{"sections":[{"heading":"…","ids":["c1"]}]}` を書く。タイトルや URL は書かない
6. `node <このスキルのフォルダ>/run.mjs render` を実行する。終了コード 2 なら `errors` を読んで `selection.json` を直し、もう一度実行する（2 回まで）
7. 完了報告として、件名、`bodyHtml`・`bodyTxt`・`subjectTxt` の絶対パス、件数、取得に失敗した情報源の数、更新が止まっている可能性のある情報源の数を書く。メールは送らない
- 失敗したときは、どの段階で何が起きたかを報告して終える

- [ ] **Step 5: 手で通しで動かす**

この PC で `skill/tech-digest/SKILL.md` の手順どおりに fetch → 選択 → render を行う。Expected: `out/<今日>/body.html` をブラウザで開くと、5 つ以下の見出しに約 30 件が並び、リンクが開ける。

- [ ] **Step 6: コミット**

```bash
git add skill test/run-mjs.test.ts
git commit -m "feat: スキル本体、関心の設定、起動用スクリプトを追加"
```

---

### Task 9: インストールと README

**Files:**
- Create: `install.sh`, `install.ps1`, `README.md`

**Interfaces:**
- Consumes: `skill/tech-digest`（Task 8）

- [ ] **Step 1: `install.sh` を書く**

Node.js のバージョンが 22.18 以上かを確かめ（満たさなければ終了コード 1）、`npm ci --omit=dev` を実行し、`~/.claude/skills/tech-digest` からリポジトリの `skill/tech-digest` へのシンボリックリンクを作る。同じ名前のリンクがあれば張り替え、リンクでないフォルダがあれば何もせずに終了コード 1 で知らせる。

- [ ] **Step 2: `install.ps1` を書く**

同じ処理を PowerShell 5.1 で書く。リンクは `New-Item -ItemType Junction` で作る（管理者権限は要らない）。

- [ ] **Step 3: この PC で `install.ps1` を試す**

Run: `powershell -ExecutionPolicy Bypass -File install.ps1`
Expected: `~/.claude/skills/tech-digest/SKILL.md` が読め、`node ~/.claude/skills/tech-digest/run.mjs fetch` が動く。もう一度実行しても失敗しない。

- [ ] **Step 4: `README.md` を書く**

次を書く。
- 何をするツールか（設計書 1 章の要約）
- インストール（clone、install スクリプト）
- 設定の直し方: `interests.md` と `config/sources.yaml` をこの PC で直して push し、実行 PC では必要なときに自分で `git pull` する。tech-digest は pull しない
- 定期実行の例: cron（`0 7 * * *`）とタスクスケジューラ。`claude -p "tech-digest スキルを実行し、できた件名と HTML 本文を Gmail で自分宛てに送って"`
- 許可設定の例: `--allowedTools` に `Bash(node:*)`、`Read`、`Write`、Gmail の送信ツールを入れる
- 環境変数 `QIITA_TOKEN`（任意）
- 出力ファイルの場所と、メール末尾の「取得できなかった情報源」「更新が止まっている可能性のある情報源」の見方
- Gmail で HTML 本文を送れるかは未確認であること（Task 10 で結果を書く）

README は日本語の文書なので、仕上げる前に yomiyasu スキルで推敲する。

- [ ] **Step 5: コミット**

```bash
git add install.sh install.ps1 README.md
git commit -m "docs: インストールスクリプトと README を追加"
```

---

### Task 10: 実行 PC での確認（利用者と一緒に行う）

この作業は実行 PC で行う。実装者だけでは完了できないので、手順を利用者に渡す。

- [ ] **Step 1: 実行 PC で clone し、install スクリプトを実行する**
- [ ] **Step 2: `claude -p` で README の呼び出し例を手で実行し、自分宛てにメールが届くことを確かめる**

Expected: 件名が `技術記事ダイジェスト YYYY-MM-DD（N件）`。Gmail で見出しとリンクが崩れずに表示され、リンクが開ける。

- [ ] **Step 3: HTML 本文を送れなかった場合は、テキスト本文を送る呼び出し例に README を直す**
- [ ] **Step 4: README の「未確認」の記述を、確かめた結果に書き換えてコミットする**
- [ ] **Step 5: cron かタスクスケジューラに登録し、翌朝メールが届くことを確かめる**
