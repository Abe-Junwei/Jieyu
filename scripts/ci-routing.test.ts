import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';

it('limits documentation routing to known additions and edits against the tested base', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'jieyu-ci-scope-'));
  const env = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  const classify = (base: string) =>
    spawnSync('bash', [resolve('scripts/ci-docs-only.sh'), base], { cwd, env }).status;
  const commit = (file: string) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), file);
    git('add', '.');
    git('commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  try {
    git('init', '-q');
    git('config', 'user.name', 'fixture');
    git('config', 'user.email', 'fixture@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'core.hooksPath', '.git/no-hooks');
    const base = commit('README.md');
    const docs = commit('docs/execution/plans/设计 规划.md');
    expect(classify(base)).toBe(0);
    expect(classify('')).not.toBe(0);
    writeFileSync(join(cwd, 'README.md'), 'updated');
    const design = commit('design/jieyu-paper/design-registry.json');
    expect(classify(docs)).toBe(0);
    expect(classify(base)).not.toBe(0);
    writeFileSync(join(cwd, 'README.md'), 'mixed');
    const mixed = commit('src/app.ts');
    expect(classify(design)).not.toBe(0);
    mkdirSync(join(cwd, 'docs/adr'));
    git('mv', 'src/app.ts', 'docs/adr/renamed.md');
    const renamed = commit('docs/adr/other.md');
    expect(classify(mixed)).not.toBe(0);
    const guide = commit('user-guide/a.md');
    expect(classify(renamed)).not.toBe(0);
    git('rm', 'README.md');
    commit('docs/adr/next.md');
    expect(classify(guide)).not.toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
