import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error — .mjs guard script without type declarations
import { detectSddTriggerSignals, hasSpecDirectoryActivity, isDesktopUiChange, isDevAgentConfigOnlyChange, verifyDevAgentWorkflow } from './check-dev-agent-workflow-verify.mjs';

describe('detectSddTriggerSignals', () => {
  it.each([
    'src/pages/useFooBarController.ts',
    'src/services/ProbeService.ts',
    'src/ai/config/featureFlags.ts',
    'src/featureFlags.ts',
    'src/db/migrations/foo.test.ts',
  ])('does not require a trio solely for %s', (path) => {
    for (const status of ['A', '??', 'M']) {
      expect(verifyDevAgentWorkflow([{ path, status }])).toEqual([]);
    }
  });

  it.each(['src/db/migrations/addField.ts', 'src/db/schemas.ts', 'src/db/desktop/schema.ts'])(
    'requires a ready spec for persistent format risk in %s',
    (path) => {
      for (const status of ['A', 'M', 'D', '??', 'R']) {
        expect(verifyDevAgentWorkflow([{ path, status }])[0]).toContain('SDD 触发信号');
      }
    },
  );

  it('checks cross-layer work, not the number of controllers', () => {
    const files = ['A', 'B', 'C'].map((name) => ({
      path: `src/pages/use${name}Controller.ts`, status: 'M',
    }));
    expect(detectSddTriggerSignals(files)).toEqual([]);
    expect(detectSddTriggerSignals([...files, { path: 'src/services/Foo.test.ts', status: 'M' }])).toEqual([]);
    const changes = [files[0], { path: 'src/services/Foo.ts', status: 'A' }];
    expect(verifyDevAgentWorkflow(changes)[0]).toContain('cross_layer');
  });
});

describe('isDevAgentConfigOnlyChange', () => {
  it('returns true for hooks + guard scripts only', () => {
    expect(
      isDevAgentConfigOnlyChange([
        { path: '.cursor/hooks/stop-verify.mjs', status: 'M' },
        { path: 'scripts/check-dev-agent-workflow-verify.mjs', status: 'M' },
        { path: 'AGENTS.md', status: 'M' },
        { path: 'ENGINEERING.md', status: 'M' },
      ]),
    ).toBe(true);
  });

  it('returns false when product code is also changed', () => {
    expect(
      isDevAgentConfigOnlyChange([
        { path: 'AGENTS.md', status: 'M' },
        { path: 'src/pages/useFooController.ts', status: 'A' },
      ]),
    ).toBe(false);
  });
});

describe('isDesktopUiChange', () => {
  it('matches a one-line desktop page edit and ignores tests and old pages', () => {
    expect(isDesktopUiChange({ path: 'src/pages/DesktopProjectReadPage.tsx', status: 'M' })).toBe(true);
    expect(isDesktopUiChange({ path: 'src/pages/DesktopProjectReadPage.test.tsx', status: 'M' })).toBe(false);
    expect(isDesktopUiChange({ path: 'src/pages/TranscriptionPage.tsx', status: 'M' })).toBe(false);
    expect(isDesktopUiChange({ path: 'src/components/NoteBadge.tsx', status: 'A' })).toBe(true);
    expect(isDesktopUiChange({ path: 'src/components/NoteBadge.tsx', status: 'M' })).toBe(false);
  });
});

describe('verifyDevAgentWorkflow', () => {
  it('skips SDD gate for dev-agent config-only diffs', () => {
    const failures = verifyDevAgentWorkflow([
      { path: '.cursor/hooks/stop-verify.mjs', status: 'M' },
      { path: 'scripts/check-dev-agent-workflow-verify.mjs', status: 'M' },
    ]);
    expect(failures).toEqual([]);
  });

  it('fails when SDD signals present but no spec activity', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'src/db/desktop/schema.ts', status: '??' },
    ]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain('SDD 触发信号');
    expect(failures[0]).toContain('schema_touch');
  });

  it('does not treat a missing slug as an implement spec', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'src/db/desktop/schema.ts', status: 'A' },
      { path: 'docs/execution/specs/my-feature/design.md', status: 'A' },
    ]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain('SDD 触发信号');
  });

  it('fails a desktop page edit that does not update a non-draft spec', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'src/pages/DesktopProjectReadPage.tsx', status: 'M' },
    ]);
    expect(failures.some((failure: string) => failure.includes('UI 精稿对照'))).toBe(true);
  });

  it('passes a desktop page edit when the updated spec is ready', () => {
    const failures = verifyDevAgentWorkflow(
      [
        { path: 'src/pages/DesktopProjectReadPage.tsx', status: 'M' },
        { path: 'docs/execution/specs/my-feature/design.md', status: 'M' },
      ],
      { isUiSpecReady: (slug: string) => slug === 'my-feature' },
    );
    expect(failures.filter((failure: string) => failure.includes('UI 精稿对照'))).toEqual([]);
  });

  it('passes when the touched slug is an existing non-draft spec', () => {
    const failures = verifyDevAgentWorkflow(
      [
        { path: 'src/db/desktop/schema.ts', status: 'A' },
        { path: 'docs/execution/specs/my-feature/design.md', status: 'A' },
      ],
      { isImplementSpecReady: (slug: string) => slug === 'my-feature' },
    );
    expect(failures).toEqual([]);
  });

  it('fails when a migration only edits the specs index', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'src/db/migrations/addField.ts', status: 'A' },
      { path: 'docs/execution/specs/README.md', status: 'M' },
    ]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain('SDD 触发信号');
  });

  it('fails when a migration only deletes an unrelated spec', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'src/db/migrations/addField.ts', status: 'A' },
      { path: 'docs/execution/specs/old-feature/design.md', status: 'D' },
    ]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain('SDD 触发信号');
  });

  it('passes when the only spec change is the index and nothing triggered SDD', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'docs/execution/specs/README.md', status: 'M' },
    ]);
    expect(failures).toEqual([]);
  });

  it('fails when spec touched but research guard reports placeholders', () => {
    const failures = verifyDevAgentWorkflow(
      [{ path: 'docs/execution/specs/x/design.md', status: 'M' }],
      { specResearchFailures: ['docs/execution/specs/x/design.md: §1 占位符'] },
    );
    expect(failures[0]).toContain('spec Research 未填实');
  });

  it('passes for trivial src changes without SDD signals', () => {
    const failures = verifyDevAgentWorkflow([
      { path: 'src/utils/formatDate.ts', status: 'M' },
    ]);
    expect(failures).toEqual([]);
  });
});

describe('hasSpecDirectoryActivity', () => {
  it('ignores _template', () => {
    expect(
      hasSpecDirectoryActivity([
        { path: 'docs/execution/specs/_template/design.md', status: 'M' },
      ]),
    ).toBe(false);
  });

  it('ignores the specs index and deletions', () => {
    expect(
      hasSpecDirectoryActivity([
        { path: 'docs/execution/specs/README.md', status: 'M' },
        { path: 'docs/execution/specs/old-feature/design.md', status: 'D' },
      ]),
    ).toBe(false);
  });
});

describe('specSlugReadyOnDisk', () => {
  it('rejects a draft trio and accepts a non-draft trio', () => {
    const root = mkdtempSync(join(tmpdir(), 'jieyu-spec-'));
    try {
      for (const slug of ['draft-feature', 'ready-feature']) {
        const dir = join(root, slug);
        mkdirSync(dir);
        writeFileSync(join(dir, 'requirements.md'), '# r\n');
        writeFileSync(join(dir, 'tasks.md'), '# t\n');
      }
      writeFileSync(join(root, 'draft-feature', 'design.md'), '---\nstatus: draft\n---\n# d\n');
      writeFileSync(join(root, 'ready-feature', 'design.md'), '---\nstatus: accepted\n---\n# d\n');

      const draftFailures = verifyDevAgentWorkflow(
        [
          { path: 'src/db/migrations/addField.ts', status: 'A' },
          { path: 'docs/execution/specs/draft-feature/design.md', status: 'A' },
        ],
        { specRoot: root },
      );
      expect(draftFailures.length).toBe(1);

      const readyFailures = verifyDevAgentWorkflow(
        [
          { path: 'src/db/migrations/addField.ts', status: 'A' },
          { path: 'docs/execution/specs/ready-feature/requirements.md', status: 'A' },
        ],
        { specRoot: root },
      );
      expect(readyFailures).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
