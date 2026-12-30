import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function git(root, ...args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd();
}
function paths(root, ...args) {
  return git(root, ...args)
    .split('\0')
    .filter(Boolean);
}
function baseOf(root, firstPush = false) {
  for (const ref of ['@{upstream}', 'refs/remotes/origin/main', 'refs/heads/main', 'HEAD']) {
    try {
      const base = git(root, 'merge-base', 'HEAD', ref);
      if (!firstPush || base !== git(root, 'rev-parse', 'HEAD')) return base;
    } catch {
      /* Try the next existing base. */
    }
  }
  return git(root, 'hash-object', '-w', '-t', 'tree', '--stdin');
}

/** Manual checks include working changes; pre-push checks the actual refs and requires matching checkout. `bases` collects the resolved diff bases. */
export function changedPaths(root, { base, pushInput, bases = [] } = {}) {
  if (pushInput !== undefined) {
    const selected = new Set();
    for (const line of pushInput.trim().split('\n').filter(Boolean)) {
      const [, local, , remote] = line.trim().split(/\s+/);
      if (
        !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(local ?? '') ||
        !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(remote ?? '')
      )
        throw new Error('Malformed pre-push input');
      if (/^0+$/.test(local)) continue; // Ref deletion has no source to check.
      if (git(root, 'rev-parse', `${local}^{commit}`) !== git(root, 'rev-parse', 'HEAD')) {
        throw new Error(
          'Check out the pushed commit before running this hook; another ref cannot be verified against this working tree.',
        );
      }
      if (git(root, 'status', '--porcelain', '--untracked-files=all')) {
        throw new Error(
          'Pre-push needs a clean working tree so checks verify the pushed commit. Commit or set aside changes; use check:changed while editing.',
        );
      }
      let before = remote;
      if (/^0+$/.test(remote)) before = baseOf(root, true);
      else {
        try {
          git(root, 'cat-file', '-e', `${remote}^{commit}`);
        } catch {
          before = git(root, 'hash-object', '-w', '-t', 'tree', '--stdin');
        }
      }
      bases.push(before);
      paths(root, 'diff', '--name-only', '-z', '--no-renames', before, local, '--').forEach(
        (file) => selected.add(file),
      );
    }
    return [...selected].sort();
  }
  const resolvedBase = base ?? baseOf(root);
  bases.push(resolvedBase);
  return [
    ...new Set([
      ...paths(root, 'diff', '--name-only', '-z', '--no-renames', resolvedBase, '--'),
      ...paths(root, 'ls-files', '--others', '--exclude-standard', '-z'),
    ]),
  ].sort();
}

export function checksFor(files, root = process.cwd()) {
  const checks = [];
  const css = files.some(
    (file) =>
      /^src\/styles\//.test(file) ||
      (/^src\/.*\.tsx$/.test(file) && !/\.(test|spec)\./.test(file)) ||
      /^src\/.*style.*\.ts$/i.test(file) ||
      /^(design\/.*tokens|scripts\/(check-css|css-|test-visual-css)|(?:lint-staged|stylelint|\.stylelint|vite\..*config)|package\.json$)/.test(
        file,
      ),
  );
  if (css)
    checks.push(
      ['check:css-architecture'],
      ['check:css-a11y'],
      ['check:css-unused-selectors'],
      ['test:visual-css'],
    );
  if (
    files.some((file) =>
      /^(tests\/e2e-desktop\/|src\/i18n\/|scripts\/check-desktop-selectors|playwright\.desktop)/.test(
        file,
      ),
    )
  )
    checks.push(['check:desktop-selectors']);
  if (
    files.some((file) =>
      /^(electron\/|src\/(?:desktop|db\/desktop)\/|scripts\/(?:check-desktop-history-coverage|desktop-history-coverage|lib\/desktop-history-inventory)|package\.json$|\.github\/workflows\/ci\.yml$)/.test(
        file,
      ),
    )
  )
    checks.push(['check:desktop-history-coverage']);
  if (
    files.some((file) =>
      /^(electron\/|src\/(pages|components|desktop|db\/desktop)\/|scripts\/(audit-desktop-cli|cli-|desktop-history-coverage)|docs\/execution\/specs\/desktop-cli-contract-access\/|\.github\/workflows\/ci\.yml$)/.test(
        file,
      ),
    )
  ) {
    checks.push(
      ['node', '--test', 'scripts/cli-baseline.test.mjs'],
      ['node', 'scripts/audit-desktop-cli.mjs', '--check'],
      [
        'exec',
        'vitest',
        'run',
        'src/desktop/cli/deliveryParity.test.ts',
        'src/desktop/cli/inputParity.test.ts',
        'src/desktop/cli/reopenParity.test.ts',
        '--testTimeout=60000',
      ],
    );
  }
  const tests = new Set();
  if (
    files.some((file) =>
      /^(?:\.github\/workflows\/electron-smoke\.yml|scripts\/(?:desktop-project-flow|desktop-dev|check-desktop-default-flags|test-windows-ffmpeg-installer)(?:\.test)?\.(?:mjs|ps1))$/.test(
        file,
      ),
    )
  ) {
    checks.push(['check:desktop-default-flags']);
    tests.add('scripts/check-desktop-default-flags.test.mjs');
  }
  if (
    files.some((f) =>
      [
        'scripts/check-pixso-panel.mjs',
        'design/jieyu-paper/design-registry.json',
        'design/jieyu-paper/DESIGN.md',
        'src/components/ui/DialogShell.tsx',
        'src/components/ui/ModalPanel.tsx',
        'src/styles/foundation/dialog-shell.css',
        'src/styles/foundation/panel-design-presets.css',
      ].includes(f),
    )
  )
    tests.add('scripts/check-pixso-panel.test.ts');
  for (const file of files) {
    if (/\.test\.[cm]?[jt]sx?$/.test(file) && existsSync(resolve(root, file))) tests.add(file);
    if (
      /^src\/(?:db\/desktop|desktop|pages|components|hooks\/desktop)\/.*\.[tj]sx?$/.test(file) &&
      !/\.(test|spec)\./.test(file)
    ) {
      const stem = file.replace(/\.[tj]sx?$/, '');
      for (const ext of ['ts', 'tsx'])
        if (existsSync(resolve(root, `${stem}.test.${ext}`))) tests.add(`${stem}.test.${ext}`);
    }
  }
  if (files.includes('src/db/desktop/schema.ts')) tests.add('src/db/desktop/schema.test.ts');
  if (
    files.some((file) =>
      /^(scripts\/(?:check-(changed|desktop-selectors|user-guide-impact)|guide-(flags|records|review))|\.husky\/pre-push|\.cursor\/hooks\/(after-file-edit-format|stop-verify))/.test(
        file,
      ),
    )
  )
    tests.add('scripts/check-local-gates.test.ts');
  const native = [...tests].filter((file) => /^scripts\/.*\.test\.mjs$/.test(file)).sort();
  const vitest = [...tests].filter((file) => !native.includes(file)).sort();
  if (vitest.length) checks.push(['exec', 'vitest', 'run', ...vitest]);
  if (native.length) checks.push(['node', '--test', ...native]);
  return checks;
}

async function reviewGuide(root, options) {
  try {
    const { reportRanges } = await import('./guide-review.mjs');
    reportRanges(root, options);
  } catch (error) {
    console.log('[user-guide-impact] INCOMPLETE ' + error.message);
  }
}

export async function main(argv = process.argv.slice(2)) {
  const root = process.cwd();
  const baseIndex = argv.indexOf('--base');
  if (baseIndex >= 0 && !argv[baseIndex + 1]) throw new Error('--base requires a Git ref');
  const impactOnly = argv.includes('--guide-impact-only');
  if (impactOnly) {
    const headIndex = argv.indexOf('--head');
    if (headIndex >= 0 && !argv[headIndex + 1]) throw new Error('--head requires a Git ref');
    if (argv.includes('--replay') && (baseIndex < 0 || headIndex < 0))
      throw new Error('--replay requires explicit --base and --head');
    await reviewGuide(root, {
      bases: [
        baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.GUIDE_IMPACT_BASE ?? baseOf(root)),
      ],
      head: headIndex >= 0 ? argv[headIndex + 1] : process.env.GUIDE_IMPACT_HEAD,
      pr: process.env.GUIDE_IMPACT_PR === 'true',
      replay: argv.includes('--replay'),
    });
    return 0;
  }
  const base = baseIndex >= 0 ? argv[baseIndex + 1] : undefined;
  const bases = [];
  const files = changedPaths(root, {
    bases,
    ...(base ? { base } : {}),
    ...(argv.includes('--pre-push') ? { pushInput: readFileSync(0, 'utf8') } : {}),
  });
  const checks = checksFor(files, root).flatMap((check) =>
    check[1] === 'scripts/audit-desktop-cli.mjs' && bases.length
      ? [...new Set(bases)].map((before) => [...check, '--base', before])
      : check[0] === 'check:desktop-history-coverage'
        ? [...new Set(bases)].map((before) => [...check, '--', '--base', before])
        : [check],
  );
  if (
    files.some((file) =>
      /^src\/.*\.(tsx|css)$|useFocusTrap\.ts$|panel-acceptance\.json$|check-panel-controls|^tests\/e2e-desktop\//.test(
        file,
      ),
    )
  )
    checks.unshift(['node', 'scripts/check-panel-controls.mjs', ...new Set(bases)]);
  console.log(
    `[check:changed] ${files.length} changed path(s); checks use the whole working tree, never rewrite baselines.`,
  );
  if (
    files.some(
      (file) => /^src\/(pages|desktop|components)\//.test(file) && !/\.(test|spec)\./.test(file),
    )
  ) {
    console.log(
      '[check:changed] UI changed: review removed/renamed actions and their tests; run the relevant desktop-flow case with --grep before completion (not the full suite in this hook).',
    );
  }
  await reviewGuide(root, { bases, head: argv.includes('--pre-push') ? 'HEAD' : undefined });
  let status = 0;
  for (const check of checks) {
    if (check[0] === 'node') {
      console.log(`[check:changed] node ${check.slice(1).join(' ')}`);
      if (argv.includes('--dry-run')) continue;
      const started = performance.now();
      const result = spawnSync(process.execPath, check.slice(1), { cwd: root, stdio: 'inherit' });
      console.log(
        `[check:changed] ${check.join(' ')} ${(performance.now() - started).toFixed(0)}ms`,
      );
      if (result.status !== 0) status = result.status ?? 1;
      continue;
    }
    const args = check[0] === 'exec' ? ['exec', '--', ...check.slice(1)] : ['run', ...check];
    console.log(`[check:changed] npm ${args.join(' ')}`);
    if (argv.includes('--dry-run')) continue;
    const started = performance.now();
    const result =
      check[0] === 'exec'
        ? spawnSync(
            process.execPath,
            [resolve(root, 'node_modules/vitest/vitest.mjs'), ...check.slice(2)],
            { cwd: root, stdio: 'inherit' },
          )
        : spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
            cwd: root,
            stdio: 'inherit',
            shell: process.platform === 'win32',
          });
    console.log(`[check:changed] ${check.join(' ')} ${(performance.now() - started).toFixed(0)}ms`);
    if (result.status !== 0) status = result.status ?? 1;
  }
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(`[check:changed] ${error.message}`);
    process.exitCode = 1;
  }
}
