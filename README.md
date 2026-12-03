# tech-digest

国内外の技術ブログ、企業のテックブログ、集約サイトから新着記事を集め、関心に合う約 30 件のタイトルとリンクを、メールの件名と本文にまとめる Claude Code のスキルです。重点を置く話題は Claude Code を中心とした AI を使った開発と、Rails・TypeScript などの Web 技術です。

毎朝決まった時刻に Claude Code をヘッドレスで起動し、このスキルで件名と本文を作ります。メールは同じ実行の中で Gmail のツールが送ります。メールの送信はスキルに含みません。

## しくみ

1. `fetch`（スクリプト）が `config/sources.yaml` の全情報源（約 65 か所）を取得し、候補一覧を作る
2. Claude が `skill/tech-digest/interests.md` の基準で候補のタイトルを読み、約 30 件を選んで `selection.json` に書く
3. `render`（スクリプト）が件名・HTML 本文・テキスト本文を書き出す

前日までに載せた記事は再び載りません。取得に失敗した情報源と、更新が止まっている可能性のある情報源は、本文の末尾に出ます。

## 必要なもの

- Node.js 22.18 以上（`.ts` を Node.js で直接実行します）
- Claude Code（claude.ai のアカウントでログインしたもの。Gmail のツールを使うため）

## インストール

実行する PC で次のようにします。

```bash
git clone https://github.com/rioaki777/tech-digest.git
cd tech-digest
./install.sh          # macOS・Linux
```

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1   # Windows
```

インストールスクリプトは依存パッケージを入れ、`~/.claude/skills/tech-digest` からリポジトリの `skill/tech-digest` へリンクを張ります（Windows ではジャンクション）。コピーではないので、リポジトリを更新すれば次の実行から反映されます。

動作を確かめるには次を実行します。

```bash
node ~/.claude/skills/tech-digest/run.mjs fetch
```

## 設定の直し方

選ぶ基準とメールの見出しは `skill/tech-digest/interests.md`、情報源は `config/sources.yaml` にあります。

1. 開発用の PC でファイルを直し、commit して push する
2. 実行 PC で、反映したいときに自分で `git pull` する

tech-digest は `git pull` を行いません。いつ反映するかは利用者が決めます。

`sources.yaml` の各項目の意味はファイルの先頭のコメントにあります。情報源を一時的に止めるときは `enabled: false` を付けます。

## 定期実行

### 呼び出し方

例は macOS で、ユーザー名が `you`、リポジトリを `~/tech-digest` に clone した場合です。

```bash
claude -p "tech-digest スキルを実行し、できた件名と HTML 本文を Gmail で you@example.com 宛てに送って" \
  --allowedTools \
    'Skill(tech-digest)' \
    'Bash(node "/Users/you/.claude/skills/tech-digest/run.mjs" fetch)' \
    'Bash(node "/Users/you/.claude/skills/tech-digest/run.mjs" render)' \
    'Read' \
    'Edit(//Users/you/tech-digest/out/**)' \
    'mcp__claude_ai_Gmail__send_message'
```

- 宛先のアドレスはプロンプトに書きます。「自分宛て」だけでは宛先を決められないことがあります。
- `--allowedTools` では、スキルの起動、決まった 2 つのコマンド、`out/` への書き込み、Gmail の送信ツールだけを許可します。ヘッドレス実行では確認を求められないので、許可していない操作は失敗します。
- `Bash(node:*)` のような広い許可は使わないでください。候補のタイトルは誰でも投稿できるサイトから来るため、タイトルに仕込まれた指示で任意のコマンドが動く余地を残さないためです。
- パスは実行 PC に合わせて書き換えます（Linux では `/home/you`）。Windows では Claude が PowerShell のツールで `node` を実行することがあるので、同じ内容の `PowerShell(node "C:\Users\you\.claude\skills\tech-digest\run.mjs" fetch)` も加えます（render も同様）。
- 許可の書き方は Claude Code のバージョンで変わることがあります。初回は手で実行し、許可されずに失敗した操作がないかを出力で確かめてください。
- Gmail のツール名は実行 PC の Claude Code で `/mcp` を開いて確かめてください。

### launchd（macOS）

macOS では cron ではなく launchd の LaunchAgent で動かします。理由は次の 2 つです。

- cron は、Mac がスリープしていた時刻の実行を飛ばします。launchd はスリープ中に過ぎた実行を次に起きたときに行います。
- Claude Code は macOS ではログイン情報をキーチェーンに保存します。cron から起動するとキーチェーンを読めず、ログインしていない扱いになることがあります。LaunchAgent はログイン中のユーザーのセッションで動きます。

LaunchAgent はユーザーがログインしている間だけ動きます。また、リポジトリは「書類」「デスクトップ」「ダウンロード」の外に置いてください。この 3 つのフォルダはバックグラウンドで動く処理から読めないことがあります。

1. `~/Library/LaunchAgents/local.tech-digest.plist` を次の内容で作ります。毎朝 7 時に実行する例です。`which claude node` で `claude` と `node`（22.18 以上）の場所を確かめ、`ProgramArguments` の最初の行と `PATH` に入れてください。Homebrew の Node.js は、Apple シリコンの Mac では `/opt/homebrew/bin` にあります。

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
     <key>Label</key>
     <string>local.tech-digest</string>
     <key>WorkingDirectory</key>
     <string>/Users/you/tech-digest</string>
     <key>EnvironmentVariables</key>
     <dict>
       <key>PATH</key>
       <string>/Users/you/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
     </dict>
     <key>ProgramArguments</key>
     <array>
       <string>/Users/you/.local/bin/claude</string>
       <string>-p</string>
       <string>tech-digest スキルを実行し、できた件名と HTML 本文を Gmail で you@example.com 宛てに送って</string>
       <string>--allowedTools</string>
       <string>Skill(tech-digest)</string>
       <string>Bash(node "/Users/you/.claude/skills/tech-digest/run.mjs" fetch)</string>
       <string>Bash(node "/Users/you/.claude/skills/tech-digest/run.mjs" render)</string>
       <string>Read</string>
       <string>Edit(//Users/you/tech-digest/out/**)</string>
       <string>mcp__claude_ai_Gmail__send_message</string>
     </array>
     <key>StartCalendarInterval</key>
     <dict>
       <key>Hour</key>
       <integer>7</integer>
       <key>Minute</key>
       <integer>0</integer>
     </dict>
     <key>StandardOutPath</key>
     <string>/Users/you/tech-digest-launchd.log</string>
     <key>StandardErrorPath</key>
     <string>/Users/you/tech-digest-launchd.log</string>
   </dict>
   </plist>
   ```

2. 書式を確かめてから登録し、すぐに 1 回動かします。

   ```bash
   plutil -lint ~/Library/LaunchAgents/local.tech-digest.plist
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.tech-digest.plist
   launchctl kickstart gui/$(id -u)/local.tech-digest
   ```

失敗したときの手がかりは `~/tech-digest-launchd.log` に残ります。plist を直したら、`launchctl bootout gui/$(id -u)/local.tech-digest` で登録を外してから登録し直します。

### cron（Linux）

cron は最小限の PATH（`/usr/bin:/bin`）で動くので、`claude` と `node`（22.18 以上）の場所を PATH に入れるか、絶対パスで書きます。nvm や fnm で Node.js を入れた場合は特に注意してください。毎朝 7 時に実行する例です。

```cron
PATH=/home/you/.local/bin:/home/you/.nvm/versions/node/v22.18.0/bin:/usr/local/bin:/usr/bin:/bin
0 7 * * * cd /home/you/tech-digest && claude -p "（上の呼び出し方と同じ）" --allowedTools （上と同じ） >> "$HOME/tech-digest-cron.log" 2>&1
```

失敗したときの手がかりは `~/tech-digest-cron.log` に残ります。

### タスクスケジューラ（Windows）

「基本タスクの作成」で毎日 7 時の実行を登録し、操作に次を指定します。

- プログラム: `claude` の絶対パス（PowerShell で `(Get-Command claude).Source` を実行すると分かります）
- 引数: 上の呼び出し方の `-p` 以降（パスは Windows の形に書き換える）
- 開始: リポジトリのフォルダ

## 環境変数

- `QIITA_TOKEN`（任意）: Qiita API のアクセストークン。なくても動きますが、認証なしでは 1 時間に 60 回までに制限されます

## 出力

`out/<日付>/` に次のファイルができます。`out/` と `state/` は git の管理外です。

| ファイル | 中身 |
|---|---|
| `candidates.json` / `candidates.txt` | 候補一覧。txt は Claude が読む 1 行 1 候補の形 |
| `selection.json` | Claude が選んだ記事の id と見出し |
| `subject.txt` | 件名（例: `技術記事ダイジェスト 2026-12-03（31件）`） |
| `body.html` | HTML 本文 |
| `body.txt` | テキスト本文 |

`state/known.json` には取得した記事の URL、初めて見た日時、載せた日を記録します。同じ日に再実行すると、その日に載せた記事も候補に残るので、送信に失敗したときはそのままやり直せます。

本文の末尾の欄は次の意味です。

- 取得できなかった情報源: その日の取得でエラーになった情報源。何日も続くなら URL が変わった可能性があります
- 更新が止まっている可能性のある情報源: 最新の記事が `stale_days`（既定 30 日）より古い情報源。第三者が作っているフィード（Anthropic News など）が止まったときに気づくための欄です

## 未確認の点

Gmail のツールで HTML 本文を送れるかは、まだ確かめていません。送れない場合は呼び出し方の「HTML 本文」を「テキスト本文（body.txt）」に変えてください。

## 開発

```bash
npm install
npm test            # node:test
npm run typecheck   # tsc --noEmit
```

設計書と実装計画は `docs/superpowers/` にあります。
