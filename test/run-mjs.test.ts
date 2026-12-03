import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = fileURLToPath(new URL('../skill/tech-digest', import.meta.url));

function linkedSkillDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tech-digest-link-'));
  const link = join(dir, 'tech-digest');
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
  return link;
}

test('run.mjs は未知のコマンドで使い方を出して終了コード 1', () => {
  const r = spawnSync(process.execPath, [join(linkedSkillDir(), 'run.mjs'), 'unknown'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /fetch/);
  assert.match(r.stderr, /render/);
});

test('run.mjs はリンク経由で呼んでもリポジトリの render を実行する', () => {
  const r = spawnSync(process.execPath, [join(linkedSkillDir(), 'run.mjs'), 'render', '--date', '1999-01-01'], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /candidates\.json がありません/);
  assert.doesNotMatch(r.stderr, /Cannot find module/);
});
