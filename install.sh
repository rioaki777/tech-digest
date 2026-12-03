#!/usr/bin/env bash
# tech-digest をこのマシンの Claude Code にインストールする（macOS・Linux）。
# - Node.js 22.18 以上かを確かめる
# - 実行時の依存パッケージを入れる
# - ~/.claude/skills/tech-digest からこのリポジトリの skill/tech-digest へシンボリックリンクを張る
set -euo pipefail

repo="$(cd "$(dirname "$0")" && pwd)"
skills_dir="${HOME}/.claude/skills"
link="${skills_dir}/tech-digest"
target="${repo}/skill/tech-digest"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js が見つかりません。22.18 以上を入れてください。" >&2
  exit 1
fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)'; then
  echo "Node.js $(node -v) は古すぎます。22.18 以上を入れてください。" >&2
  exit 1
fi

(cd "$repo" && npm ci --omit=dev)

mkdir -p "$skills_dir"
if [ -L "$link" ]; then
  rm "$link"
elif [ -e "$link" ]; then
  echo "${link} がリンクではないフォルダとして存在します。中身を確かめてから消し、もう一度実行してください。" >&2
  exit 1
fi
ln -s "$target" "$link"

echo "インストールしました: ${link} -> ${target}"
echo "動作確認: node \"${link}/run.mjs\" fetch"
