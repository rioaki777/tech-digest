# tech-digest 設計書

作成日: 2026-12-03

## 1. 目的

利用者は Rails と TypeScript を書く Web エンジニアで、Claude Code などを使った AI 開発をしている。国内外の技術ブログ、企業のテックブログ、まとめサイトから、毎朝その日に読む記事を選びたい。

tech-digest は Claude Code のスキルで、新しく公開された技術記事から約 30 件を選び、タイトルとリンクの一覧をメールの件名と本文の形で作る。利用者は一覧を眺め、気になった記事のリンクを自分で開いて読む。

重点を置く話題は次の 2 つ。

- Claude Code、AI コーディングエージェント、LLM を使った開発
- Web 技術（Rails、Ruby、TypeScript、JavaScript、フロントエンド）

## 2. 運用の流れ

1. 利用者の別の PC（以下、実行 PC）にこのリポジトリを clone し、スキルをインストールする。
2. 毎朝決まった時刻に、cron（Windows ならタスクスケジューラ）が Claude Code をヘッドレス（`claude -p`）で起動する。
3. Claude Code が tech-digest スキルを実行し、件名と本文を作る。
4. 同じ Claude Code の実行の中で、Gmail の MCP ツール（`mcp__claude_ai_Gmail__send_message` など）が件名と本文を使ってメールを送る。

メール送信（手順 4）はスキルに含めない。スキルの責任は、送信側がそのまま使える件名と本文を決まった場所に書き出し、そのパスを報告するところまでとする。

## 3. ゴール・非ゴール・失敗とみなす状態

### ゴール

- 毎朝、約 30 件の記事のタイトルとリンクが、話題ごとの見出しに分かれて届く。
- Claude Code の新しいリリースや Anthropic の公式発表のような一次情報は取りこぼさない。
- 前日までに載せた記事は再び載らない。
- 情報源はあとから設定ファイルで追加・削除できる。
- 人の操作なしで毎日動く。

### 非ゴール

- 記事の要約、一行コメント、読む価値の説明（タイトルとリンクだけで足りると利用者が判断した）
- 記事本文の取得と解析
- 英語タイトルの翻訳
- 利用者が選んだ記事の記録や、選択結果を使った学習
- メール送信
- 複数の利用者への対応

### 失敗とみなす状態（技術的に動いていても失敗）

- 一覧が長すぎて、毎朝全部のタイトルに目を通せない（目安 30 件、多くても 40 件まで）
- 同じ記事が何日も続けて載る
- フィードが壊れて取得できなくなったことに何週間も気づけない
- Claude Code の大きなリリースが一覧に載らない
- Gmail で表示したときにリンクが切れる、レイアウトが崩れる

## 4. 制約

- 実行 PC は、利用者がこのリポジトリを開発している PC とは別のマシン。Claude Code が動き、スクリプトの実行、外部サイトへのアクセス、ファイルの保存ができる。OS は未確定なので、スクリプトとインストール手順は Windows・macOS・Linux のどれでも動くようにする。
- 実行はヘッドレスで、途中で人の確認を求められない。スキルが使うコマンドは、`claude -p` の許可設定（`--allowedTools` か settings.json）で事前に許可できる、少数の決まったコマンドに限る。
- スクリプトは TypeScript（Node.js）で書く。利用者が普段使う言語だからである。
- 1 回の実行にかかる時間とトークンは小さく抑える。Claude が読むのは候補記事のタイトルと付随情報だけで、記事本文は読まない。

## 5. 作り方の検討

| 案 | 内容 | 長所 | 短所 |
|---|---|---|---|
| A. スクリプトですべて処理 | スクリプトが RSS を取得し、キーワードと人気度で 30 件に絞り、件名と本文まで作る。Claude は実行と受け渡しだけ | 速く安く、結果が毎回同じ | キーワード一致でしか判断できない。「AI エージェントで開発効率 3 倍」のように、Claude Code の話でもタイトルにその語がない記事を落とす |
| **B. 集めるのはスクリプト、選ぶのは Claude（採用）** | スクリプトが RSS を取得して候補一覧を作る。Claude が利用者の関心に照らしてタイトルを読み、約 30 件を選ぶ | タイトルの意味で選べる。読むのはタイトルだけなので、候補が数百件でもトークンの負担は小さい | 選び方が毎回少し変わる |
| C. Claude だけで処理 | スクリプトなしで、Claude が各サイトを直接読みに行く | 作るのが簡単 | 情報源が数十か所になると遅く、高く、取りこぼしが出やすい |

利用者は B を選んだ。目的は「Claude Code まわりを追う」ことで、この話題の記事はタイトルに決まった語が入るとは限らず、キーワード一致ではもっとも拾いにくいからである。取得はスクリプトで確実にし、判断が要るところだけを Claude に任せる。

## 6. 全体構成

```
tech-digest/
  skill/tech-digest/
    SKILL.md            スキル本体。Claude が従う手順
    interests.md        利用者の関心。選ぶ基準
  config/sources.yaml   情報源の一覧
  src/
    fetch.ts            フィードを取得し、候補一覧を作る
    render.ts           Claude の選択結果から件名と本文を作る
    ...                 共通処理
  state/                実行 PC だけに置く。git 管理外
    known.json          取得したことのある記事の URL、初めて見た日時、載せた日
  out/                  実行 PC だけに置く。git 管理外
    YYYY-MM-DD/
      candidates.json
      selection.json
      subject.txt
      body.html
      body.txt
  install.sh / install.ps1
  README.md
```

1 回の実行は 3 段階に分かれる。

1. 取得（スクリプト）: `fetch` が `config/sources.yaml` の全情報源を取得し、候補一覧 `candidates.json` を書く。
2. 選択（Claude）: Claude が `interests.md` と `candidates.json` を読み、載せる記事と見出しを選んで `selection.json` を書く。
3. 整形（スクリプト）: `render` が `selection.json` から `subject.txt`、`body.html`、`body.txt` を作り、載せた記事を `known.json` に記録する。

整形をスクリプトに任せるのは、Claude に HTML を直接書かせると、URL の書き写しミスやレイアウトの揺れが起きうるからである（設計者の判断）。Claude は候補の ID と見出しだけを返し、タイトルと URL は必ず元のフィードの値を使う。

## 7. 各部の仕様

### 7.1 情報源の設定（`config/sources.yaml`）

情報源ごとに次の項目を持つ。

- `id`: 一意な識別子
- `name`: 表示名（メール本文に出す。例: `Zenn`、`はてブ`、`HN`）
- `type`: 取得方法。`feed`（RSS/Atom/RDF）、`zenn_api`、`qiita_api`、`devto_api` のいずれか
- `url`: フィードか API の URL
- `category`: `official`（公式・一次情報）、`aggregator_jp`、`company_jp`、`community_en`、`blog_en` のいずれか
- `always_include`（任意）: `true` なら、新着は件数の上限に関係なく必ず載せる。Claude Code のリリースや Anthropic の公式発表に使う
- `include_title` / `exclude_title`（任意）: タイトルに対する正規表現。量が多く関係の薄い記事が大半を占める情報源（例: DevelopersIO は AWS の記事が大半）や、不要な項目がある情報源（例: Codex のリリースの `alpha`）を、Claude に渡す前に絞る
- `freshness`（任意）: 新しさの判定に使う日時。`published`（公開日時、省略時）か `first_seen`（初めて取得した日時）。7.2 を参照
- `stale_days`（任意）: 最新の記事がこの日数より古ければ「更新が止まっている可能性」として報告する。省略時は 30 日。更新のまれな公式ブログ（TypeScript、React など）は長めにする
- `enabled`（任意）: `false` で一時的に無効にする

API を使う情報源を設けるのは、調査で次のことがわかったからである。

- Zenn のトピック別フィードは新着順の 20 件しか入らない。claudecode トピックは 1 日に約 60 件の投稿があるので、1 日 1 回の取得ではほとんどを取りこぼす。Qiita のタグ別フィードは 4 件、dev.to のタグ別フィードは 12 件しか入らない。
- これらのサイトの JSON API は人気度（Zenn の `liked_count`、Qiita の `stocks_count`、dev.to の `positive_reactions_count`）付きで記事を返し、人気度で絞り込める。
- 利用者がほしいのは全件ではなく、読む価値の高い約 30 件である。だから、新着をすべて追うより、人気度で絞った一覧を取るほうが目的に合う。

初期の情報源の一覧は「9. 情報源リスト」に示す。

### 7.2 取得（`fetch`）

- 全情報源を並列に取得する。1 情報源あたりのタイムアウトを設け（目安 15 秒）、失敗した情報源は飛ばして処理を続ける。User-Agent を明示する（ツール名だけの汎用的な値にし、利用者の個人情報は入れない）。
- `type` ごとに取得と解析の処理を分ける。`feed` は RSS 2.0、RSS 1.0（RDF。はてなブックマークが使う）、Atom を読む。
- 各記事を次の形に正規化する: `id`（実行内で一意な短い番号）、`title`、`url`、`source`（情報源の `id` と `name`）、`category`、`published_at`（ない場合は空）、`popularity`（取れる場合のみ）、`always_include`。
- 人気度は次の値を使う。
  - はてなブックマーク: 各項目の `hatena:bookmarkcount`
  - Hacker News（hnrss.org）: 本文の `Points: N`
  - Zenn API: `liked_count`
  - Qiita API: `stocks_count`
  - dev.to API: `positive_reactions_count`
- `include_title` / `exclude_title` を適用する。
- 次の記事を候補から除く。
  - 以前の日に載せた記事（`known.json` で判定）。今日載せた記事は除かない。送信に失敗して同じ日に再実行したとき、同じ一覧を作り直せるようにするためである
  - 古い記事。公開日時が 48 時間より前のもの（前回の実行が失敗した翌日も取りこぼさないため、24 時間より長くとる）。次の 2 つは判定に使う日時が違う。
    - 公開日時のない記事（Google Developers Blog など）は、`known.json` に記録した「初めて見た日時」で代わりに判定する。
    - 人気度の下限で絞る情報源（`freshness: first_seen` を指定したもの。Qiita API の `stocks:>N`、はてブ検索の `users=N`、はてブ人気エントリー、Zenn API の人気順、HN の `points=N` など）の記事は、公開日時ではなく「初めて見た日時」が 48 時間以内かで判定する。記事は公開から数日かけて人気度が上がり、下限を超えたころには公開から 48 時間を過ぎていることが多いためである。ただし公開から 7 日を超えた記事は除く（設計者の判断）。
  - 同じ実行の中での重複。URL を正規化して判定する（`utm_*` などの追跡用パラメータ、末尾のスラッシュ、`http`/`https` の違いを無視）
- 取得した記事の URL は載せたかどうかに関係なく `known.json` に「初めて見た日時」と一緒に記録する。公開日時のない記事の新しさを判定するためである（設計者の判断）。初回の実行では、公開日時のない記事がすべて新着に見えるが、一度きりなので許容する。
- 情報源ごとに最新の記事の日時を調べ、`stale_days` より古ければ「更新が止まっている可能性」として記録する。第三者が生成している非公式フィード（Anthropic News など）は、止まっても取得エラーにならないので、この検知が要る。
- 出力 `candidates.json` には候補の配列、取得に失敗した情報源の一覧（情報源名とエラーの種類）、更新が止まっている可能性のある情報源の一覧を入れる。
- 候補が多すぎて Claude の入力が膨らむのを防ぐため、上限を設ける（目安 600 件）。超えた場合は `always_include` を優先し、残りは人気度と公開日時の新しい順に残す。

### 7.3 利用者の関心（`interests.md`）

Claude が記事を選ぶ基準を、利用者が自分の言葉で編集できる Markdown で書く。初期内容は次のとおり。

- 最優先: Claude Code（リリース、新機能、使い方、事例）、AI コーディングエージェント、MCP、スキル、LLM を使った開発の実践
- 優先: Rails、Ruby、TypeScript、JavaScript、React などフロントエンド、Web の標準や基盤技術
- 国内と海外の記事を両方入れる
- 避けたいもの: 広告やセミナー告知、初心者向けの入門記事の量産、ほぼ同じ内容の記事の重複

### 7.4 選択（Claude、`SKILL.md` に手順を書く）

- `always_include` の候補はすべて載せる。
- 残りから、合計が約 30 件（多くても 40 件）になるように、`interests.md` に照らして選ぶ。人気度は参考にするが、それだけでは決めない。
- 同じ話題の記事が複数あるときは、一次情報か、人気度の高いほうを残す。
- 見出しは次の 5 つ（利用者が確認済み）。あとから変えられるよう、コードには書かず `interests.md` に置く。記事が 0 件の見出しは出さない。
  1. 公式・リリース
  2. Claude Code・AI 開発
  3. Rails・Ruby
  4. TypeScript・フロントエンド
  5. その他の注目記事
- 出力 `selection.json` は見出しごとの候補 ID の配列とする。Claude はタイトルや URL を書かない。

### 7.5 整形（`render`）

- `selection.json` の ID に対応する候補を `candidates.json` から引き、本文を作る。存在しない ID があればエラーにし、Claude にやり直させる。
- 件名: `技術記事ダイジェスト 2026-12-03（31件）` の形式。
- HTML 本文: 見出しごとに記事を並べる。1 件は「リンク付きタイトル」と「情報源名・人気度」（例: `Zenn`、`はてブ 120`、`HN 340pt`）の 1 行。Gmail で崩れないよう、外部 CSS や `<style>` 要素に頼らず、インラインスタイルと単純な要素だけを使う。
- テキスト本文: HTML 本文と同じ内容を、タイトルと URL を 2 行で並べる形で書く。HTML メールを送れない場合の予備。
- 本文の末尾に、取得に失敗した情報源と、更新が止まっている可能性のある情報源を一覧で出す。これで、フィードが壊れたことに気づける。
- `known.json` に載せた記事の日付を記録する。最後に見てから 30 日より古い記録は消す（初めて見た日時で消すと、フィードに残り続ける公開日時のない記事が、消したあとに新着として再び載るため）。
- 記事が 1 件もない日も、その旨を書いた本文を作る（メールが届かないと、故障と区別できないため）。

### 7.6 スキルの完了報告

スキルは最後に、`subject.txt`、`body.html`、`body.txt` の絶対パスと、件名、件数、取得に失敗した情報源の数を報告する。送信側（同じ実行の中の Gmail ツール）はこの報告を使う。

Gmail ツールが HTML 本文を送れるか、ヘッドレス実行で使えるかは、まだ確かめていない（Gmail ツールは claude.ai のコネクタなので、実行 PC の Claude Code が claude.ai のアカウントでログインしている必要がある）。どちらでも送れるよう、HTML 本文とテキスト本文の両方を作る。送信時は Claude がファイルの中身をツールの引数に写すことになるので、写し間違いの影響を小さくするため、HTML は単純に保ち、全体を数十 KB 以内に収める（設計者の判断）。実行 PC で HTML 送信を試し、結果を README に書くのは実装の最後の作業とする。

### 7.7 インストールと定期実行

- 利用者は `interests.md` と `sources.yaml` をこの開発用 PC で編集し、git に push する。実行 PC で `git pull` するかどうか、いつするかは利用者が手で決める。tech-digest は pull を行わず、制御もしない。
- そのため、実行 PC では clone したリポジトリの作業ツリーをそのまま使う。利用者が pull すれば、次の実行から変更が反映される。
- `install.sh`（macOS・Linux）と `install.ps1`（Windows）が依存パッケージを入れ、`~/.claude/skills/tech-digest` からリポジトリの `skill/tech-digest` へのリンクを作る。macOS・Linux はシンボリックリンク、Windows は管理者権限の要らないディレクトリジャンクションを使う（設計者の判断）。コピーにしないのは、pull した変更を反映させるためである。スキルは自分の実体の場所からリポジトリのルートを割り出し、スクリプトと設定を呼ぶ。
- README に、cron とタスクスケジューラの設定例、`claude -p` の呼び出し例、必要な許可設定（スクリプトの実行と Gmail ツール）の例を書く。呼び出しの例は次のとおり。

```
claude -p "tech-digest スキルを実行し、できた件名と HTML 本文を Gmail で自分宛てに送って"
```

## 8. エラー時の動き

| 状況 | 動き |
|---|---|
| 一部のフィードが取得できない | 飛ばして続ける。本文の末尾に一覧で出す |
| すべてのフィードが取得できない | 記事 0 件として本文を作り、すべて失敗したことを本文に書く |
| `selection.json` の ID が不正 | `render` がエラーを返し、Claude が選び直す |
| `render` が失敗し続ける | スキルは失敗を報告して終わる。「載せた日」は記録しない |

「載せた日」は整形が成功したときにだけ記録する。メール送信の失敗はスキルの外なので検知しない。送信に失敗した日の記事は翌日には載らない（許容する）。

## 9. 情報源リスト

2026-12-03 に各 URL を実際に取得し、RSS/Atom/RDF か JSON が返ることを確かめた。この一覧を `config/sources.yaml` の初期値にする（選定は設計者の判断。利用者はあとから自由に増減できる）。人気度の下限や人気順で取る情報源（はてブ、Zenn API、Qiita API、dev.to API、Hacker News）には `freshness: first_seen` を指定する。

### 9.1 公式・一次情報（`official`）

| 名前 | 種類・URL | 備考 |
|---|---|---|
| Claude Code releases | feed: `https://github.com/anthropics/claude-code/releases.atom` | `always_include` |
| Claude ブログ | feed: `https://claude.com/blog/rss.xml` | `always_include`。リダイレクトされる |
| Anthropic News（非公式） | feed: `https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_news.xml` | `always_include`。公式の RSS はない。第三者が生成しているので止まりうる |
| Anthropic Engineering（非公式） | feed: `https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_engineering.xml` | `always_include`。同上。Content-Type が text/plain で返る |
| Claude Agent SDK (TypeScript) releases | feed: `https://github.com/anthropics/claude-agent-sdk-typescript/releases.atom` | タイトルはバージョン番号だけ |
| OpenAI News | feed: `https://openai.com/news/rss.xml` | 1440 件入っていて重い |
| OpenAI Codex releases | feed: `https://github.com/openai/codex/releases.atom` | `exclude_title: alpha` |
| GitHub Changelog | feed: `https://github.blog/changelog/feed/` | |
| GitHub Blog | feed: `https://github.blog/feed/` | |
| Google Developers Blog | feed: `https://developers.googleblog.com/rss/` | 公開日時がない |
| Ruby on Rails ブログ | feed: `https://rubyonrails.org/feed.xml` | This Week in Rails を含む |
| Ruby 公式ニュース | feed: `https://www.ruby-lang.org/en/feeds/news.rss` | 日本語版より早い |
| TypeScript ブログ | feed: `https://devblogs.microsoft.com/typescript/feed/` | `stale_days` を長めに |
| Node.js ブログ | feed: `https://nodejs.org/en/feed/blog.xml` | |
| React ブログ | feed: `https://react.dev/rss.xml` | `stale_days` を長めに |
| Next.js ブログ | feed: `https://nextjs.org/feed.xml` | |

### 9.2 国内の集約サイト（`aggregator_jp`）

| 名前 | 種類・URL | 備考 |
|---|---|---|
| はてブ テクノロジー人気エントリー | feed: `https://b.hatena.ne.jp/hotentry/it.rss` | 人気度あり |
| はてブ 検索「Claude Code」 | feed: `https://b.hatena.ne.jp/q/Claude%20Code?mode=rss&sort=recent&users=20` | `users` で下限を指定 |
| はてブ 検索「Rails」 | feed: `https://b.hatena.ne.jp/q/Rails?mode=rss&sort=recent&users=5` | |
| はてブ 検索「TypeScript」 | feed: `https://b.hatena.ne.jp/q/TypeScript?mode=rss&sort=recent&users=20` | |
| Zenn トレンド | feed: `https://zenn.dev/feed` | |
| Zenn claudecode（人気順） | zenn_api: `https://zenn.dev/api/articles?topicname=claudecode&order=daily` | 非公式 API |
| Zenn rails | feed: `https://zenn.dev/topics/rails/feed` | 件数が少なくフィードで足りる |
| Zenn typescript（人気順） | zenn_api: `https://zenn.dev/api/articles?topicname=typescript&order=daily` | |
| Qiita 人気の記事 | feed: `https://qiita.com/popular-items/feed` | |
| Qiita ClaudeCode | qiita_api: `https://qiita.com/api/v2/items?query=tag%3AClaudeCode+stocks%3A%3E5&per_page=20` | 認証なしは 1 時間 60 回。トークン（環境変数）があれば使う |
| Qiita Rails | qiita_api: `tag:Rails stocks:>3` の同形 | |
| Qiita TypeScript | qiita_api: `tag:TypeScript stocks:>10` の同形 | |
| Publickey | feed: `https://www.publickey1.jp/atom.xml` | |

### 9.3 国内の企業テックブログ（`company_jp`）

Rails を主に使う企業を優先した。どのフィードにも人気度はない。

- SmartHR: `https://tech.smarthr.jp/feed`
- freee: `https://developers.freee.co.jp/feed`
- マネーフォワード: `https://moneyforward-dev.jp/feed`
- STORES: `https://product.st.inc/feed`
- ANDPAD: `https://tech.andpad.co.jp/feed`
- タイミー: `https://tech.timee.co.jp/feed`
- Findy: `https://tech.findy.co.jp/feed`
- ESM アジャイル事業部: `https://blog.agile.esm.co.jp/feed`
- クックパッド: `https://techlife.cookpad.com/feed`
- ペパボ: `https://tech.pepabo.com/feed.rss`
- メルカリ: `https://engineering.mercari.com/blog/feed.xml`
- サイボウズ: `https://blog.cybozu.io/feed`
- LINEヤフー: `https://techblog.lycorp.co.jp/ja/feed/index.xml`
- DeNA: `https://engineering.dena.com/blog/index.xml`
- CyberAgent: `https://developers.cyberagent.co.jp/blog/feed/`
- LayerX: `https://tech.layerx.co.jp/feed`
- ZOZO: `https://techblog.zozo.com/feed`
- はてな: `https://developer.hatenastaff.com/feed`
- クラスメソッド DevelopersIO: `https://dev.classmethod.jp/feed/`（12 月は 1 日約 100 件で、AWS の記事が大半。`include_title` で Claude、AI、LLM、MCP、TypeScript などに絞る）

### 9.4 海外の集約サイト・コミュニティ（`community_en`）

| 名前 | 種類・URL | 備考 |
|---|---|---|
| Hacker News フロントページ | feed: `https://hnrss.org/frontpage?points=100` | 人気度あり |
| Hacker News 検索 | feed: `https://hnrss.org/newest?q=Claude+Code+OR+Anthropic+OR+LLM&points=50` | |
| Lobsters ai / vibecoding | feed: `https://lobste.rs/t/ai,vibecoding.rss` | |
| Lobsters ruby / javascript / web | feed: `https://lobste.rs/t/ruby,javascript,web.rss` | |
| dev.to claudecode（人気順） | devto_api: `https://dev.to/api/articles?tag=claudecode&top=1` | 質のばらつきが大きいので人気順で取る |
| dev.to rails | feed: `https://dev.to/feed/tag/rails` | |
| RubyFlow | feed: `https://rubyflow.com/rss` | |

### 9.5 海外の個人ブログ・ニュースレター（`blog_en`）

- Simon Willison: `https://simonwillison.net/atom/everything/`
- Latent Space: `https://www.latent.space/feed`
- The Pragmatic Engineer: `https://newsletter.pragmaticengineer.com/feed`
- Armin Ronacher: `https://lucumr.pocoo.org/feed.atom`
- Martin Fowler: `https://martinfowler.com/feed.atom`
- Evil Martians: `https://evilmartians.com/chronicles.atom`
- Rails at Scale: `https://railsatscale.com/feed.xml`
- JavaScript Weekly: `https://cprss.s3.amazonaws.com/javascriptweekly.com.xml`
- Ruby Weekly: `https://cprss.s3.amazonaws.com/rubyweekly.com.xml`
- Node Weekly: `https://cprss.s3.amazonaws.com/nodeweekly.com.xml`
- React Status: `https://cprss.s3.amazonaws.com/react.statuscode.com.xml`

### 9.6 入れなかった情報源

- Reddit（r/ClaudeAI、r/rails など）: 認証なしの取得が 404、429、403 で失敗した。OAuth が要るので見送る。
- Zenn と dev.to の typescript、ai などのタグ別フィード: 量が多すぎて取りこぼす。人気順の API で代える。
- Qiita のタグ別フィード: 4 件しか入らない。API で代える。
- gihyo.jp、CodeZine、Vercel ブログ: 告知が多く、関連の薄い記事の割合が高い。
- Echo JS: 公開日時がなく、人気度も取れない。
- 更新が止まっているもの: AINews 単独版、Total TypeScript、swyx.io など。

## 10. 実装者に任せること

- RSS の解析に使うライブラリと、TypeScript の実行方法（`tsx` を使うか、Node.js の型除去機能を使うか）。依存は少なくする
- テストの範囲と方法。少なくとも、正規化、重複除去、期間による除外、`render` の出力は単体テストを書く
- `candidates.json` と `selection.json` の細かなスキーマ
- HTML 本文の細かな見た目
- 実行ログの残し方
