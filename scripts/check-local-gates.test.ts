import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  renameSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
// @ts-expect-error — existing Node guard scripts use .mjs without declarations
import { changedPaths, checksFor } from './check-changed.mjs';
// @ts-expect-error — existing Node guard scripts use .mjs without declarations
import { checkSelectors } from './check-desktop-selectors.mjs';

// Git exports repository-local variables to hooks; fixture repositories must not inherit them.
const gitEnvironment = new Map(
  execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((key) => [key, process.env[key]] as const),
);
beforeAll(() => {
  for (const key of gitEnvironment.keys()) delete process.env[key];
});
afterAll(() => {
  for (const [key, value] of gitEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const roots: string[] = [];
function repo() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-local-gates-'));
  roots.push(root);
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.hooksPath', '/dev/null');
  const write = (file: string, text = 'fixture') => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  write('README.md');
  git('add', '.');
  git('commit', '-qm', 'base');
  return { root, git, write };
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

it('selects existing CSS gates for CSS, TSX, tokens and guard configuration, but not documentation', () => {
  for (const path of [
    'src/styles/new.css',
    'src/pages/DesktopFoo.tsx',
    'src/utils/layerStyle.ts',
    'design/paper/tokens.json',
    'scripts/check-css-a11y.mjs',
    'lint-staged.config.mjs',
    'package.json',
    'vite.config.ts',
  ]) {
    expect(checksFor([path]).slice(0, 4)).toEqual([
      ['check:css-architecture'],
      ['check:css-a11y'],
      ['check:css-unused-selectors'],
      ['test:visual-css'],
    ]);
  }
  expect(checksFor(['docs/readme.md'])).toEqual([]);
  for (const input of [
    'design/jieyu-paper/design-registry.json',
    'src/components/ui/DialogShell.tsx',
    'scripts/check-pixso-panel.mjs',
  ]) {
    expect(
      checksFor([input]).some((command: string[]) =>
        command.includes('scripts/check-pixso-panel.test.ts'),
      ),
    ).toBe(true);
  }
  expect(checksFor(['src/i18n/dictionaries/en-US.ts'])).toContainEqual(['check:desktop-selectors']);
});

it('passes the real comparison SHA to history coverage for manual checks and pre-push', () => {
  const { root, git, write } = repo();
  const base = git('rev-parse', 'HEAD');
  write('src/db/desktop/newWriter.ts', 'export const value = 1;');
  write('user-guide/guide.json', JSON.stringify({ articles: [], scenarios: [] }));
  const script = resolve('scripts/check-changed.mjs');
  const manual = spawnSync(process.execPath, [script, '--dry-run', '--base', base], { cwd: root, encoding: 'utf8' });
  expect(manual.status).toBe(0);
  expect(manual.stdout).toContain(`npm run check:desktop-history-coverage -- --base ${base}`);
  expect(manual.stdout).toContain(`node scripts/audit-desktop-cli.mjs --check --base ${base}`);
  git('add', '.');
  git('commit', '-qm', 'new writer');
  const head = git('rev-parse', 'HEAD');
  const push = spawnSync(process.execPath, [script, '--dry-run', '--pre-push'], {
    cwd: root, encoding: 'utf8', input: `refs/heads/main ${head} refs/heads/main ${base}\n`,
  });
  expect(push.status).toBe(0);
  expect(push.stdout).toContain(`npm run check:desktop-history-coverage -- --base ${base}`);
  expect(push.stdout).toContain(`node scripts/audit-desktop-cli.mjs --check --base ${base}`);
});

it('runs independent schema contracts and the retained test of a removed UI module', () => {
  const { root, write } = repo();
  write('src/pages/DesktopFoo.test.tsx');
  const checks = checksFor(['src/db/desktop/schema.ts', 'src/pages/DesktopFoo.tsx'], root);
  expect(checks[checks.length - 1]).toEqual([
    'exec',
    'vitest',
    'run',
    'src/db/desktop/schema.test.ts',
    'src/pages/DesktopFoo.test.tsx',
  ]);
});

it('finds committed, staged, unstaged, untracked, deleted and renamed paths without breaking spaces or Chinese', () => {
  const { root, git, write } = repo();
  write('src/styles/旧 文件.css');
  write('deleted.ts');
  git('add', '.');
  git('commit', '-qm', 'seed');
  const base = git('rev-parse', 'HEAD');
  git('checkout', '-qb', 'feature');
  renameSync(join(root, 'src/styles/旧 文件.css'), join(root, 'src/styles/new file.css'));
  rmSync(join(root, 'deleted.ts'));
  git('add', '.');
  git('commit', '-qm', 'rename and delete');
  write('staged.ts');
  git('add', '.');
  write('README.md', 'unstaged');
  write('新文件.ts');
  expect(changedPaths(root, { base })).toEqual(
    [
      'README.md',
      'deleted.ts',
      'src/styles/new file.css',
      'src/styles/旧 文件.css',
      'staged.ts',
      '新文件.ts',
    ].sort(),
  );
});

it('dispatches native mjs tests to Node while retaining Vitest for TypeScript', () => {
  const { root, write } = repo();
  write('scripts/native.test.mjs');
  write('scripts/example.test.ts');
  expect(checksFor(['scripts/native.test.mjs', 'scripts/example.test.ts'], root)).toEqual([
    ['exec', 'vitest', 'run', 'scripts/example.test.ts'],
    ['node', '--test', 'scripts/native.test.mjs'],
  ]);
});

it('executes native tests through the changed-check CLI and propagates failures', () => {
  const { root, write } = repo();
  const file = 'scripts/native test.test.mjs';
  const run = () => spawnSync(process.execPath, [resolve('scripts/check-changed.mjs'), '--base', 'HEAD'], {
    cwd: root, encoding: 'utf8',
  });
  write(file, "import test from 'node:test'; test('native success', () => {});\n");
  const passed = run();
  expect(passed.status).toBe(0);
  expect(passed.stdout).toContain('native success');
  write(file, "import test from 'node:test'; test('native failure', () => { throw new Error('expected failure'); });\n");
  const failed = run();
  expect(failed.status).not.toBe(0);
  expect(failed.stdout).toContain('native failure');
});

it('uses push SHAs, supports new branches and deletion, and rejects mismatched or dirty checkouts', () => {
  const { root, git, write } = repo();
  const before = git('rev-parse', 'HEAD');
  git('checkout', '-qb', 'feature');
  write('src/styles/new.css');
  git('add', '.');
  git('commit', '-qm', 'change');
  const after = git('rev-parse', 'HEAD');
  const input = (local: string, remote: string) =>
    `refs/heads/feature ${local} refs/heads/feature ${remote}\n`;
  const zero = '0'.repeat(40);
  expect(changedPaths(root, { pushInput: input(after, before) })).toEqual(['src/styles/new.css']);
  expect(changedPaths(root, { pushInput: input(after, 'f'.repeat(40)) })).toEqual([
    'README.md',
    'src/styles/new.css',
  ]);
  expect(changedPaths(root, { pushInput: input(after, zero) })).toEqual(['src/styles/new.css']);
  expect(changedPaths(root, { pushInput: input(zero, before) })).toEqual([]);
  expect(() => changedPaths(root, { pushInput: input(before, after) })).toThrow(/Check out/);
  write('untracked.ts');
  expect(() => changedPaths(root, { pushInput: input(after, before) })).toThrow(
    /clean working tree/,
  );
});

it('a docs-only CLI plan does not run npm or modify files', () => {
  const { root, write } = repo();
  write('docs/guide.md');
  const result = spawnSync(
    process.execPath,
    [resolve('scripts/check-changed.mjs'), '--base', 'HEAD', '--dry-run'],
    { cwd: root, encoding: 'utf8' },
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('1 changed path(s)');
  expect(result.stdout).not.toContain('npm run');
});

it('checks all files on the initial push instead of comparing HEAD with itself', () => {
  const { root, git } = repo();
  const head = git('rev-parse', 'HEAD');
  expect(
    changedPaths(root, {
      pushInput: `refs/heads/main ${head} refs/heads/main ${'0'.repeat(40)}\n`,
    }),
  ).toEqual(['README.md']);
});

it('marks agent verification for absolute and relative desktop-test paths', () => {
  const { root, write } = repo();
  write('.cursor/hooks/placeholder');
  write('scripts/placeholder');
  write('tests/e2e-desktop/flow.spec.ts');
  for (const file of ['.cursor/hooks/after-file-edit-format.mjs', 'scripts/check-changed.mjs', 'scripts/check-user-guide-impact.mjs']) {
    copyFileSync(resolve(file), join(root, file));
  }
  const sentinel = join(root, '.cursor/hooks/.verify-pending');
  for (const file of [
    'tests/e2e-desktop/flow.spec.ts',
    join(root, 'tests/e2e-desktop/flow.spec.ts'),
  ]) {
    const result = spawnSync(
      process.execPath,
      [join(root, '.cursor/hooks/after-file-edit-format.mjs')],
      {
        cwd: root,
        encoding: 'utf8',
        input: JSON.stringify({ file_path: file }),
      },
    );
    expect(result.status).toBe(0);
    expect(existsSync(sentinel)).toBe(true);
    rmSync(sentinel);
  }
});

it('the hook CLI rejects an invalid checkout before executing checks', () => {
  const { root, git } = repo();
  const head = git('rev-parse', 'HEAD');
  const result = spawnSync(process.execPath, [resolve('scripts/check-changed.mjs'), '--pre-push'], {
    cwd: root,
    encoding: 'utf8',
    input: `refs/heads/main ${head} refs/heads/main invalid-sha\n`,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('check:changed');
});

it('executes the real pre-push hook against a local bare remote and blocks an unverified working tree', () => {
  const { root, git, write } = repo();
  const remote = mkdtempSync(join(tmpdir(), 'jieyu-gate-remote-'));
  roots.push(remote);
  git('init', '--bare', '-q', remote);
  git('remote', 'add', 'origin', remote);
  git('config', 'core.hooksPath', '.git/hooks');
  write('scripts/check-changed.mjs');
  write('.git/info/exclude', 'scripts/check-changed.mjs\nscripts/check-user-guide-impact.mjs\n');
  copyFileSync(resolve('scripts/check-changed.mjs'), join(root, 'scripts/check-changed.mjs'));
  copyFileSync(resolve('scripts/check-user-guide-impact.mjs'), join(root, 'scripts/check-user-guide-impact.mjs'));
  copyFileSync(resolve('.husky/pre-push'), join(root, '.git/hooks/pre-push'));
  chmodSync(join(root, '.git/hooks/pre-push'), 0o755);
  const push = () => spawnSync('git', ['push', 'origin', 'main'], { cwd: root, encoding: 'utf8' });
  expect(push().status).toBe(0);
  write('docs/new.md');
  git('add', '.');
  git('commit', '-qm', 'guide');
  write('untracked.ts');
  const rejected = push();
  expect(rejected.status).not.toBe(0);
  expect(rejected.stderr).toContain('clean working tree');
});

it('checks label literals, regexes, constants and filter text, while preserving English and fixture exceptions', () => {
  expect(
    checkSelectors(`
    const label = /^新建语音转写$/;
    page.getByRole('menuitem', { name: label });
    page.getByText('合并');
    page.getByLabel(/名称/);
    page.locator('button').filter({ hasText: '删除' });
  `),
  ).toHaveLength(4);
  expect(
    checkSelectors(`
    page.getByRole('button', { name: 'Merge with the next segment', exact: true });
    page.getByText(/^(Delete|删除)$/);
    // desktop-selector-data: 中文文稿名是用户提供的测试数据。
    page.getByRole('button', { name: '中文文稿', exact: true });
    // desktop-selector-locale: zh-CN case explicitly verifies Chinese UI.
    page.getByRole('button', { name: '打开项目文件夹' });
  `),
  ).toEqual([]);
});

it('handles shadowed constants and does not mistake regex syntax for an English label', () => {
  expect(
    checkSelectors(String.raw`
    const label = '删除';
    page.getByText(label);
    function english() { const label = 'Delete'; page.getByText(label); }
    page.getByRole('button', { name: /^删除\s*\d+$/ });
    page.getByText(/^\u5220\u9664$/);
  `),
  ).toHaveLength(3);
});


it('reports guide impact without treating unchanged prose or mapping edits as failures', async () => {
  const { guideImpact, diffI18nKeys, parseI18nKeyMap, normalizeI18nValue } = await import(
    // @ts-expect-error — existing Node guard scripts use .mjs without declarations
    './check-user-guide-impact.mjs'
  );
  const manifest = {
    articles: [
      {
        id: 'save',
        source: 'save.md',
        state: 'boundary',
        scenarios: ['save'],
        dictKeys: ['app.desktopRead.leaveRetry'],
      },
      {
        id: 'start',
        source: 'start.md',
        state: 'boundary',
        scenarios: [],
        dictKeys: ['app.help.quickStart'],
      },
      { id: 'draft', source: 'draft.md', state: 'draft', scenarios: ['save'], dictKeys: [] },
    ],
    scenarios: [
      {
        id: 'save',
        testFile: 'tests/save.spec.ts',
        testTitle: 'saved',
        sourcePaths: ['src/desktop/save.ts', 'src/styles/desktop-save.css'],
      },
    ],
  };
  const unchanged = guideImpact(manifest, ['src/desktop/save.ts', 'src/pages/Unmapped.tsx']);
  expect(unchanged.articles).toEqual([
    {
      id: 'save',
      source: 'user-guide/src/save.md',
      updated: false,
      paths: ['src/desktop/save.ts'],
      keys: [],
      tests: ['saved'],
      images: [],
    },
  ]);
  expect(unchanged.unmapped).toEqual(['src/pages/Unmapped.tsx']);
  expect(guideImpact(manifest, ['src/desktop/save.ts', 'user-guide/guide.json']).articles[0].updated).toBe(false);
  expect(guideImpact(manifest, ['src/desktop/save.ts', 'user-guide/src/save.md']).articles[0].updated).toBe(true);
  expect(guideImpact(manifest, ['README.md'])).toMatchObject({ articles: [], unmapped: [], screenshotReview: null });

  const oneKey = guideImpact(manifest, ['src/i18n/dictionaries/zh-CN.ts'], {
    changedKeys: new Set(['app.desktopRead.leaveRetry']),
    formalImages: [{ imageId: 'save-retry', articleId: 'save' }],
  });
  expect(oneKey.articles.map((article: { id: string }) => article.id)).toEqual(['save']);
  expect(oneKey.articles[0].keys).toEqual(['app.desktopRead.leaveRetry']);
  expect(oneKey.articles[0].images).toEqual(['save-retry']);
  expect(oneKey.images).toEqual(['save-retry']);
  expect(
    guideImpact(manifest, ['src/i18n/dictionaries/zh-CN.ts'], {
      changedKeys: new Set(['app.unrelated.button']),
    }).articles,
  ).toEqual([]);

  const failed = guideImpact(manifest, ['src/i18n/dictionaries/zh-CN.ts'], {
    keyDiffFailed: true,
    keyDiffNote: 'boom',
    keyDiffPaths: ['src/i18n/dictionaries/zh-CN.ts'],
  });
  expect(failed.articles).toEqual([]);
  expect(failed.keyDiffFailed).toBe(true);

  expect(
    guideImpact(manifest, ['src/styles/tokens.css'], {
      formalImages: [{ imageId: 'save-retry', articleId: 'save' }],
    }).screenshotReview,
  ).toBe('all');
  expect(
    guideImpact(manifest, ['src/styles/tokens.css'], {
      formalImages: [{ imageId: 'save-retry', articleId: 'save' }],
    }).images,
  ).toEqual(['save-retry']);
  expect(guideImpact(manifest, ['src/styles/shell.css']).articles).toEqual([]);
  expect(guideImpact(manifest, ['src/styles/shell.css']).unmapped).toEqual(['src/styles/shell.css']);
  expect(guideImpact(manifest, ['src/styles/desktop-save.css']).articles[0].id).toBe('save');

  expect(parseI18nKeyMap(`export const DICT_KEYS = [\n  'app.help.open',\n  'app.help.opening',\n];`).has('app.help.open')).toBe(
    true,
  );
  expect(
    [...diffI18nKeys(`'app.help.open': '使用说明',\n`, `'app.help.open': '打开说明',\n'app.help.quickStart': '快速',\n`)].sort(),
  ).toEqual(['app.help.open', 'app.help.quickStart']);
  expect(normalizeI18nValue(`'hello ' +\n  'world',`)).toBe('hello world');
  expect(normalizeI18nValue(`'hello world',\n  // trailing note`)).toBe('hello world');
  expect(
    [...diffI18nKeys(
      `'app.help.open': '使用说明',\n'app.help.opening': '打开',\n`,
      `'app.help.open': '使用说明',\n  // comment between keys\n'app.help.opening': '打开',\n`,
    )],
  ).toEqual([]);
  expect(
    [...diffI18nKeys(
      `'app.help.open': '使用' + '说明',\n`,
      `'app.help.open': '使用' +\n  '说明',\n`,
    )],
  ).toEqual([]);
});


it('the standalone guide-impact command warns and succeeds without running product checks', () => {
  const { root, write } = repo();
  write('user-guide/guide.json', JSON.stringify({ articles: [{ id: 'save', source: 'save.md', state: 'boundary', scenarios: ['save'] }], scenarios: [{ id: 'save', sourcePaths: ['src/desktop/save.ts'], testFile: 'tests/save.spec.ts', testTitle: 'saved' }] }));
  write('src/desktop/save.ts');
  const result = spawnSync(process.execPath, [resolve('scripts/check-changed.mjs'), '--guide-impact-only', '--base', 'HEAD'], { cwd: root, encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('article unchanged; documentation edits may be unnecessary');
  expect(result.stdout).not.toContain('npm run');
});

it('guide impact without --base diffs dict keys against the merge base, not an empty file', () => {
  const { root, git, write } = repo();
  const dict = 'src/i18n/dictionaries/zh-CN.ts';
  write('user-guide/guide.json', JSON.stringify({ articles: [{ id: 'save', source: 'save.md', state: 'boundary', scenarios: [], dictKeys: ['app.save'] }], scenarios: [] }));
  write(dict, `export default {\n  'app.save': '保存',\n  'app.other': '其他',\n};\n`);
  git('add', '.');
  git('commit', '-qm', 'dict');
  const run = () =>
    spawnSync(process.execPath, [resolve('scripts/check-changed.mjs'), '--guide-impact-only'], { cwd: root, encoding: 'utf8' }).stdout;
  write(dict, `export default {\n  'app.save': '保存',\n  'app.other': '别的',\n};\n`);
  expect(run()).not.toContain('app.save');
  write(dict, `export default {\n  'app.save': '存盘',\n  'app.other': '其他',\n};\n`);
  expect(run()).toContain('app.save');
});

it('maps real transcription screenshot styles to their published tutorials', async () => {
  const { guideImpact } = await import(
    // @ts-expect-error — existing Node guard scripts use .mjs without declarations
    './check-user-guide-impact.mjs'
  );
  const manifest = JSON.parse(readFileSync(resolve('user-guide/guide.json'), 'utf8'));
  const { images } = JSON.parse(
    readFileSync(resolve('user-guide/screenshots.manifest.json'), 'utf8'),
  );
  const cases = [
    {
      file: 'src/styles/pages/desktop-transcription-workspace.css',
      articles: [
        'getting-started',
        'transcription-workspace',
        'transcription-layers',
        'transcription-segments',
        'transcription-time',
        'transcription-extended',
        'vad',
        'save-recovery',
      ],
      images: [
        'getting-started-practice-edit',
        'transcription-merge-preview',
        'transcription-merge-result',
        'transcription-selection-menu',
        'transcription-split-before',
        'transcription-text-menu',
        'transcription-wave-menu',
        'transcription-workspace',
      ],
    },
    {
      file: 'src/styles/pages/transcription-waveform.css',
      articles: ['getting-started', 'transcription-workspace', 'vad', 'save-recovery'],
      images: ['getting-started-practice-edit', 'transcription-workspace'],
    },
  ];
  for (const item of cases) {
    const report = guideImpact(manifest, [item.file], { formalImages: images });
    expect(report.articles.map((article: { id: string }) => article.id)).toEqual(item.articles);
    expect(report.images).toEqual(item.images);
    expect(report.screenshotReview).toBeNull();
    expect(report.unmapped).toEqual([]);
  }
});


it('recognises equivalent hover and keyboard selectors in a grouped CSS rule', () => {
  const { root, write } = repo();
  const run = () =>
    spawnSync(process.execPath, [resolve('scripts/check-css-a11y.mjs')], {
      cwd: root,
      encoding: 'utf8',
    });
  write(
    'src/styles/project.css',
    `.dashboard-tabs button:hover:not(:disabled, [aria-selected='true']),
     .dashboard-tabs button:focus-visible:not(:disabled, [aria-selected='true']) { color: currentColor; }`,
  );
  expect(run()).toMatchObject({ status: 0, stderr: '' });

  write(
    'src/styles/project.css',
    `.dashboard-tabs button:hover,
     .dashboard-tabs a:focus-visible { color: currentColor; }`,
  );
  expect(run()).toMatchObject({
    status: 1,
    stderr: expect.stringContaining('interactive hover selectors without focus peer'),
  });
});

it('checks changed panel controls, including controls that lose their FormField wrapper', async () => {
  // @ts-expect-error — Node guard scripts use .mjs without declarations
  const { inspect } = await import('./check-panel-controls.mjs');
  const panel = 'src/pages/DesktopExampleDialog.tsx';
  const field = '<FormField label="Title"><input /></FormField>';
  expect(inspect(panel, '', field).issues).toEqual([]);
  const menu = 'src/pages/DesktopTools.tsx';
  expect(inspect(menu, '', '<button className="btn btn-primary" />').issues).toHaveLength(1);
  expect(inspect(menu, '', '<PanelButton variant="primary">Save</PanelButton>').issues).toEqual([]);
  expect(inspect(menu, '', '<><h1>Title</h1><div role="tablist" /></>').issues).toHaveLength(2);
  expect(inspect(menu, '', '<><DesktopPageHeader /><DesktopTabs /></>').issues).toEqual([]);
  expect(inspect(menu, '', '<div role="menu" />').issues).toHaveLength(1);
  const list = '<div role="menu" className="desktop-action-menu"><button role="menuitem" /></div>';
  expect(inspect(menu, '', list).issues).toEqual([]);
  expect(inspect(menu, '', list.replace(' role="menuitem"', '')).issues).toHaveLength(1);
  expect(inspect(panel, field, '<input />').issues).toHaveLength(1);
  expect(inspect(panel, '<input />', '<><input /><input /></>').issues).toHaveLength(1);
  expect(
    inspect(panel, '', '<label className="panel-radio"><input type="radio" /></label>').issues,
  ).toEqual([]);
  expect(inspect(panel, '', '<><button /><textarea /><select /></>').issues).toHaveLength(3);
  expect(inspect(panel, '', '<PanelButton style={{ borderColor: "red" }} />').issues).toHaveLength(
    1,
  );
  const css = 'src/styles/pages/desktop-example.css';
  expect(inspect(css, '', '.box .panel-button { color: red }').issues).toHaveLength(1);
  expect(inspect(css, '', '.box .panel-button { flex: none }').issues).toEqual([]);
  expect(inspect(css, '', '.box input:focus { box-shadow: none }').issues).toHaveLength(1);
});

it('rejects a visible but incorrect shared control focus ring in either theme', async () => {
  // @ts-expect-error — Node guard scripts use .mjs without declarations
  const { captureProof } = await import('./check-panel-controls.mjs');
  const { root } = repo();
  const prefix = join(root, 'panel-buttons');
  const expected = 'rgb(92, 92, 92) solid 1.5px';
  const button = { focused: true, visible: true, expected, outline: expected, offset: '2px' };
  for (const theme of ['light', 'dark']) {
    writeFileSync(prefix + '-' + theme + '.png', Buffer.from('89504e470d0a1a0a', 'hex'));
    writeFileSync(prefix + '-' + theme + '.focus.json', JSON.stringify([button]));
  }
  expect(captureProof(prefix).dark.focused).toBe(1);
  const toggle = {
    ...button,
    type: 'button',
    className: 'panel-button directory-tree-toggle',
    offset: '-1.5px',
  };
  writeFileSync(prefix + '-dark.focus.json', JSON.stringify([toggle]));
  expect(captureProof(prefix).dark.focused).toBe(1);
  const snapped = '1px solid rgb(92, 92, 92)';
  const singleScale = { ...toggle, expected: snapped, outline: snapped, offset: '-1px' };
  writeFileSync(prefix + '-dark.focus.json', JSON.stringify([singleScale]));
  expect(captureProof(prefix).dark.focused).toBe(1);
  for (const change of [
    { offset: '1px' },
    { outline: 'black solid 2px' },
    { ...toggle, className: 'panel-button' },
    { ...toggle, offset: '2px' },
    { ...toggle, offset: '-1px' },
    { ...singleScale, offset: '-1.5px' },
  ]) {
    writeFileSync(prefix + '-dark.focus.json', JSON.stringify([{ ...button, ...change }]));
    expect(() => captureProof(prefix)).toThrow('failed focus check');
  }
});

it('rejects missing and stale evidence, unscoped exceptions and removed desktop captures', async () => {
  // @ts-expect-error — Node guard scripts use .mjs without declarations
  const { inspect, validate } = await import('./check-panel-controls.mjs');
  const { root, write, git } = repo();
  const file = 'src/pages/DesktopExampleDialog.tsx';
  const spec = 'tests/e2e-desktop/example.spec.ts';
  const jsx = '<button aria-haspopup="listbox" />';
  const result = inspect(file, '', jsx);
  const record = {
    files: { [file]: result.hash },
    spec,
    scope: 'example',
    capturedAt: '2026-12-12T08:30:00Z',
    light: { image: '0123456789abcdef', focused: 1 },
    dark: { image: 'ab123456789abcde', focused: 1 },
    error: '列表加载失败后重试',
    keyboard: 'Tab 在控件间循环，Esc 返回原按钮',
    exceptions: { [result.issues[0].id]: '列表框触发器保留方向键交互' },
  };
  write(file, jsx);
  write(spec, "await capturePanelThemes(dialog, 'example');");
  const check = (data: unknown) => validate(file, result, data, root, new Set([file]));
  expect(check(record)).toEqual([]);
  expect(check(undefined)).not.toEqual([]);
  for (const change of [
    { files: {} },
    { dark: undefined },
    { error: 'TODO' },
    { keyboard: '' },
    { inactive: '当前桌面没有挂载' },
    { exceptions: { '*': '允许所有控件' } },
  ])
    expect(check({ ...record, ...change })).not.toEqual([]);
  const ledger = 'design/jieyu-paper/panel-acceptance.json';
  write(ledger, JSON.stringify([record]));
  const run = () =>
    spawnSync(process.execPath, [resolve('scripts/check-panel-controls.mjs'), 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    });
  expect(run().status).toBe(0);
  git('add', '.');
  git('commit', '-qm', 'reviewed');
  write(file, jsx + '\n');
  write(
    ledger,
    JSON.stringify([{ ...record, files: { [file]: inspect(file, jsx, jsx + '\n').hash } }]),
  );
  const stale = run();
  expect(stale.status).toBe(1);
  expect(stale.stderr).toContain('重新采集亮暗证据');
  write(spec, "// capturePanelThemes(dialog, 'example')");
  expect(check(record)).not.toEqual([]);
});

it('reads Guide-Impact anywhere in a squash message, excluding literal samples', async () => {
  // @ts-expect-error Node scripts have no declarations
  const { records } = await import('./guide-records.mjs');
  const one = 'Guide-Impact: flag/a none no change';
  const two = 'Guide-Impact: spec/b plan - later';
  const message = [
    'subject',
    one,
    '',
    'Co-authored-by: A <a@example.org>',
    '',
    '* next',
    '    ' + one,
    '> ' + one,
    '  ~~~text',
    one,
    '~~~',
    '````',
    one,
    '```',
    one,
    '````',
    two,
  ].join('\r\n');
  expect(records(message)).toEqual([
    { line: 2, value: 'flag/a none no change' },
    { line: 17, value: 'spec/b plan - later' },
  ]);
  expect(() => records('~~~\n' + one)).toThrow(/fence/);
});

it('requires a meaningful change within each specified section', async () => {
  // @ts-expect-error Node scripts have no declarations
  const { sectionBody } = await import('./guide-records.mjs');
  const page =
    '## 保存 {#save}\n保留输入\n```\n## example\n```\n### 核实\n重试\n## 关闭 {#close}\n退出';
  const original = sectionBody(page, 'save');
  expect(sectionBody(page.replace('重试', '等待'), 'save')).not.toEqual(original);
  expect(
    sectionBody(
      page
        .replace('保存', '新标题')
        .replace('退出', '返回')
        .replace('保留输入', '保留 输入<!-- edit -->\n更新日期：2026-12-13'),
      'save',
    ),
  ).toEqual(original);
  expect(() => sectionBody(page + '\n## 保存 {#save}', 'save')).toThrow();
});

it('tracks the real imported and local flag defaults without executing them', async () => {
  // @ts-expect-error Node scripts have no declarations
  const { flagChanges } = await import('./guide-flags.mjs');
  const read = (file: string) => readFileSync(resolve(file), 'utf8');
  for (const [path, key] of [
    ['src/desktop/skeleton/sqliteStoragePortFlag.ts', 'sqliteStoragePortEnabled'],
  ]) {
    const changed = (f: string) =>
      f === path ? read(f).replace(/return .*;/, 'return true;') : read(f);
    expect(flagChanges(read, changed).keys).toEqual([key]);
    expect(flagChanges(read, (f: string) => '// note\n' + read(f)).keys).toEqual([]);
  }
  const local = (value: string) => () =>
    'const choice = ' + value + '; export const featureFlags = { a: choice, b: true } as const;';
  expect(flagChanges(local('false'), local('true')).keys).toEqual(['a']);
});

it('replays committed objects and reports missing classifications without blocking', () => {
  const { root, git, write } = repo();
  const article = 'user-guide/src/guide.md';
  const manifest = {
    articles: [{ id: 'page', source: 'guide.md', scenarios: ['s'] }],
    scenarios: [{ id: 's', sourcePaths: [], flagKeys: ['a'] }],
  };
  write('user-guide/guide.json', JSON.stringify(manifest));
  write('src/ai/config/featureFlags.ts', 'export const featureFlags = { a: false }');
  write(article, '## Test {#here}\nOld\n## Other {#else}\nKeep');
  git('add', '.');
  git('commit', '-qm', 'start');
  const base = git('rev-parse', 'HEAD');
  write('docs/adr/0022-a.md', '---\nstatus: accepted\n---');
  write('docs/adr/0022-b.md', '---\nstatus: superseded\n---');
  write('docs/execution/specs/demo/requirements.md', '---\nstatus: active\n---');
  write('docs/execution/specs/demo/tasks.md');
  write('src/ai/config/featureFlags.ts', 'export const featureFlags = { a: true }');
  write(article, '## Test {#here}\nNew\n## Other {#else}\nKeep');
  git('add', '.');
  git(
    'commit',
    '-qm',
    'first\n\nGuide-Impact: flag/a update page#here new step\n\nCo-authored-by: A <a@example.org>',
  );
  git('commit', '--allow-empty', '-qm', 'follow up\n\nGuide-Impact: adr/0022-a plan demo pending');
  write(article, 'dirty');
  const run = (ref: string) =>
    spawnSync(
      process.execPath,
      [
        resolve('scripts/check-changed.mjs'),
        '--guide-impact-only',
        '--replay',
        '--base',
        base,
        '--head',
        ref,
      ],
      { cwd: root, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true' } },
    );
  const result = run('HEAD');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('flag/a update page#here');
  expect(result.stdout).not.toContain('INVALID');
  expect(result.stdout).toContain('adr/0022-a plan demo');
  expect(result.stdout).toContain('MISSING adr/0022-b');
  expect(result.stdout.match(/^\[user-guide-impact\] MISSING spec\/demo$/gm)).toHaveLength(1);
  expect(result.stdout.match(/^::warning title=User guide review::MISSING spec\/demo$/gm)).toHaveLength(1);
  expect(run('unknown').status).toBe(0);
  expect(run('unknown').stdout).toContain('INCOMPLETE');
});

it('rejects placeholder records, mapping-only edits and unrelated anchors', async () => {
  // @ts-expect-error Node scripts have no declarations
  const { validateRecord, classifications } = await import('./guide-records.mjs');
  const side = (content: string | null, present = true) => ({
    manifest: { articles: present ? [{ id: 'a', source: 'a.md' }] : [] },
    read: (path: string) => (path === 'user-guide/src/a.md' ? content : null),
  });
  const start = side('## X {#one}\nhello\n## Y {#two}\nworld');
  const end = side('## X {#one}\nhi\n## Y {#two}\nworld');
  for (const value of [
    'none TODO',
    'none',
    'plan missing later',
    'update a changed',
    'update a#one,a#two changed',
    'update a#missing changed',
  ])
    expect(validateRecord('flag/x ' + value, start, end)).toBeTruthy();
  expect(validateRecord('flag/x update a#one why', start, end)).toBeUndefined();
  expect(validateRecord('flag/x update a why', start, side(null, false))).toBeUndefined();
  expect(validateRecord('flag/x update a why', side(null, false), start)).toBeUndefined();
  expect(validateRecord('flag/x update a why', start, side('unchanged', false))).toBeTruthy();
  expect(
    validateRecord(
      'flag/x update a#one why',
      start,
      side('## X {#new}\nhello\n## Y {#two}\nworld'),
    ),
  ).toBeTruthy();
  const active = { read: () => '---\nstatus: active\n---' };
  const draft = { read: () => '---\nstatus: draft\n---' };
  const paths = [
    'docs/execution/specs/x/tasks.md',
    'docs/adr/README.md',
    'docs/execution/specs/_template/design.md',
  ];
  expect([...classifications(paths, draft, draft)]).toEqual([['spec/x', 'draft']]);
  expect([...classifications(paths, draft, active)]).toEqual([['spec/x', true]]);
  expect([...classifications(paths, active, side(null))]).toEqual([['spec/x', true]]);
});

it('reports shared, removed or unresolved flag sources and keeps the old article mapping', async () => {
  // @ts-expect-error Node scripts have no declarations
  const { flagChanges, registry } = await import('./guide-flags.mjs');
  const source = (name: string, body: string | null) => (path: string) =>
    path === registry
      ? "import { f } from './other'; export const featureFlags={" + name + ': f(), b: f()}'
      : body;
  const old = source('a', 'export function f(){return false}');
  const missing = flagChanges(old, source('c', null));
  expect(missing.keys).toEqual(['a', 'b', 'c']);
  expect([...missing.notes].join(' ')).toMatch(/unresolved.*shared module/);
  expect(() => flagChanges(old, () => 'export const featureFlags = {')).toThrow();
  const { root, write, git } = repo();
  write(registry, 'export const featureFlags = {old: true}');
  write(
    'user-guide/guide.json',
    JSON.stringify({
      articles: [{ id: 'previous', scenarios: ['s'] }],
      scenarios: [{ id: 's', sourcePaths: [], flagKeys: ['old'] }],
    }),
  );
  git('add', '.');
  git('commit', '-qm', 'mapped');
  write(registry, 'export const featureFlags = {next: true}');
  write('user-guide/guide.json', JSON.stringify({ articles: [], scenarios: [] }));
  const result = spawnSync(
    process.execPath,
    [resolve('scripts/check-changed.mjs'), '--guide-impact-only', '--base', 'HEAD'],
    { cwd: root, encoding: 'utf8' },
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('flag/old → previous (s)');
  expect(result.stdout).toContain('flag/next → UNMAPPED');
  expect(result.stdout).not.toContain('MISSING');
});

it('retains earlier update validation when a later commit records none', () => {
  const {root,git,write}=repo();
  write('user-guide/guide.json',JSON.stringify({articles:[{id:'page',source:'page.md',scenarios:[]}],scenarios:[]}));
  write('user-guide/src/page.md','## Step {#step}\nOld');
  write('docs/execution/specs/demo/requirements.md','---\nstatus: active\n---');
  git('add','.');git('commit','-qm','baseline');
  const base=git('rev-parse','HEAD');
  write('user-guide/src/page.md','## Step {#step}\nNew');
  write('docs/execution/specs/demo/tasks.md','implemented');
  git('add','.');git('commit','-qm','implement\n\nGuide-Impact: spec/demo update page#step changed');
  write('docs/execution/specs/demo/tasks.md','verified');
  git('add','.');git('commit','-qm','verify\n\nGuide-Impact: spec/demo none evidence only');
  const run=()=>spawnSync(process.execPath,[resolve('scripts/check-changed.mjs'),'--guide-impact-only','--replay','--base',base,'--head','HEAD'],{cwd:root,encoding:'utf8'});
  expect(run().stdout).not.toContain('CONFLICT');
  expect(run().stdout).toContain('update page#step');
  write('user-guide/src/page.md','## Step {#step}\nOld');
  git('add','.');git('commit','-qm','revert tutorial\n\nGuide-Impact: spec/demo none evidence only');
  expect(run().stdout).toContain('INVALID spec/demo update');
  git('commit','--allow-empty','-qm','contradiction\n\nGuide-Impact: spec/demo none no change\nGuide-Impact: spec/demo plan - later');
  expect(run().stdout).toContain('CONFLICT spec/demo');
  expect(run().status).toBe(0);
});
