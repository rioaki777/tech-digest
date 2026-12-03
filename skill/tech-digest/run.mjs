#!/usr/bin/env node
// tech-digest の起動用スクリプト。
// このフォルダは ~/.claude/skills/tech-digest からのリンクで置かれるので、
// リンクの実体からリポジトリのルート（2 つ上）を求め、src/cli/<コマンド>.ts を実行する。
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMANDS = ['fetch', 'render'];
const [command, ...args] = process.argv.slice(2);

if (!COMMANDS.includes(command)) {
  process.stderr.write(`使い方: node run.mjs <${COMMANDS.join('|')}> [--date YYYY-MM-DD]\n`);
  process.exit(1);
}

const skillDir = realpathSync(dirname(fileURLToPath(import.meta.url)));
const root = resolve(skillDir, '..', '..');
const result = spawnSync(process.execPath, [join(root, 'src', 'cli', `${command}.ts`), ...args], { stdio: 'inherit' });
if (result.error) {
  process.stderr.write(`起動に失敗しました: ${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
