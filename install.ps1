# tech-digest をこのマシンの Claude Code にインストールする（Windows）。
# - Node.js 22.18 以上かを確かめる
# - 実行時の依存パッケージを入れる
# - ~/.claude/skills/tech-digest からこのリポジトリの skill/tech-digest へジャンクションを張る（管理者権限は不要）
$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $MyInvocation.MyCommand.Path
$skillsDir = Join-Path $HOME '.claude\skills'
$link = Join-Path $skillsDir 'tech-digest'
$target = Join-Path $repo 'skill\tech-digest'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js が見つかりません。22.18 以上を入れてください。'
  exit 1
}
$version = (node -p 'process.versions.node').Trim()
$parts = $version.Split('.') | ForEach-Object { [int]$_ }
if (-not ($parts[0] -gt 22 -or ($parts[0] -eq 22 -and $parts[1] -ge 18))) {
  Write-Error "Node.js $version は古すぎます。22.18 以上を入れてください。"
  exit 1
}

Push-Location $repo
try {
  npm ci --omit=dev
  if ($LASTEXITCODE -ne 0) { throw 'npm ci に失敗しました。' }
} finally {
  Pop-Location
}

New-Item -ItemType Directory -Force -Path $skillsDir | Out-Null
if (Test-Path -LiteralPath $link) {
  $item = Get-Item -LiteralPath $link -Force
  if ($item.LinkType -in @('Junction', 'SymbolicLink')) {
    # リンクだけを外す（リンク先の中身は消さない）
    $item.Delete()
  } else {
    Write-Error "$link がリンクではないフォルダとして存在します。中身を確かめてから消し、もう一度実行してください。"
    exit 1
  }
}
New-Item -ItemType Junction -Path $link -Target $target | Out-Null

Write-Output "インストールしました: $link -> $target"
Write-Output "動作確認: node `"$link\run.mjs`" fetch"
