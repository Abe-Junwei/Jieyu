import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkDesktopDefaultFlags } from './check-desktop-default-flags.mjs';

function fixture(
  workflow,
  flow = 'const env = process.env;\n',
  installer = "npm run build\n",
) {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-default-flags-'));
  mkdirSync(join(root, '.github/workflows'), { recursive: true });
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, '.github/workflows/electron-smoke.yml'), workflow);
  writeFileSync(join(root, 'scripts/desktop-project-flow.mjs'), flow);
  writeFileSync(join(root, 'scripts/test-windows-ffmpeg-installer.ps1'), installer);
  return root;
}

const clean = `env:
  ONNXRUNTIME_NODE_INSTALL: skip
jobs:
  smoke:
    steps:
      - run: npm test
  desktop-flow-shard:
    steps:
      - run: npm test
  desktop-flow:
    steps:
      - run: npm test
  desktop-flag-rollback:
    steps:
      - env:
          VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED: '0'
          VITE_DESKTOP_INTERLOCUTORS_ENABLED: '0'
          VITE_DESKTOP_TEXT_LANGUAGES_ENABLED: '0'
          VITE_DESKTOP_OPERATION_HISTORY_V1_ENABLED: 'false'
          VITE_DESKTOP_FIELDWORK_PANELS_ENABLED: '0'
          VITE_DESKTOP_PARTICIPANTS_ENABLED: '0'
          VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED: '0'
          VITE_DESKTOP_ASSET_NAMING_ENABLED: '0'
          VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED: '0'
          VITE_DESKTOP_LANGUAGE_DISPLAY_ENABLED: '0'
        run: npm test
  windows-installer:
    steps:
      - run: npm test
`;

test('accepts default jobs with no VITE_DESKTOP overrides', () => {
  const root = fixture(clean);
  try {
    assert.deepEqual(checkDesktopDefaultFlags(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects a main job that forces a desktop flag', () => {
  const root = fixture(
    clean.replace(
      '  desktop-flow-shard:\n    steps:\n      - run: npm test',
      "  desktop-flow-shard:\n    steps:\n      - env:\n          VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED: '0'\n        run: npm test",
    ),
  );
  try {
    assert.match(checkDesktopDefaultFlags(root).join('\n'), /desktop-flow-shard must not set/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects the desktop flow script when it injects VITE_DESKTOP flags', () => {
  const root = fixture(clean, "env: { VITE_DESKTOP_HELP_ENABLED: 'true' }\n");
  try {
    assert.match(checkDesktopDefaultFlags(root).join('\n'), /desktop-project-flow/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects the Windows installer script when it forces desktop flags', () => {
  const root = fixture(clean, 'const env = process.env;\n', "$env:VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED = 'true'\n");
  try {
    assert.match(
      checkDesktopDefaultFlags(root).join('\n'),
      /test-windows-ffmpeg-installer\.ps1 must not set/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
