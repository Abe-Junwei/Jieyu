import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAIN_JOBS = ['smoke', 'desktop-flow-shard', 'desktop-flow', 'windows-installer'];
const ROLLBACK_JOB = 'desktop-flag-rollback';
const FLAG = /VITE_DESKTOP_[A-Z0-9_]+/g;
const WINDOWS_INSTALLER = 'scripts/test-windows-ffmpeg-installer.ps1';

function jobsOf(text) {
  const jobs = new Map();
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const job = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    if (job) {
      current = job[1];
      jobs.set(current, []);
      continue;
    }
    if (current) jobs.get(current).push(line);
  }
  return jobs;
}

function flagsIn(text) {
  return [...new Set(text.match(FLAG) ?? [])];
}

export function checkDesktopDefaultFlags(root = process.cwd()) {
  const failures = [];
  const workflow = readFileSync(resolve(root, '.github/workflows/electron-smoke.yml'), 'utf8');
  const flow = readFileSync(resolve(root, 'scripts/desktop-project-flow.mjs'), 'utf8');
  const installer = readFileSync(resolve(root, WINDOWS_INSTALLER), 'utf8');
  const jobs = jobsOf(workflow);
  const workflowEnv = workflow.split(/^jobs:\s*$/m)[0] ?? '';

  if (FLAG.test(workflowEnv)) {
    failures.push('electron-smoke.yml workflow env must not set VITE_DESKTOP_*');
  }
  FLAG.lastIndex = 0;

  for (const job of MAIN_JOBS) {
    if (!jobs.has(job)) {
      failures.push(`electron-smoke.yml is missing main job ${job}`);
      continue;
    }
    const found = flagsIn(jobs.get(job).join('\n'));
    if (found.length > 0) {
      failures.push(`${job} must not set ${found.join(', ')}`);
    }
  }

  if (!jobs.has(ROLLBACK_JOB)) {
    failures.push(`electron-smoke.yml is missing ${ROLLBACK_JOB}`);
  } else {
    const body = jobs.get(ROLLBACK_JOB).join('\n');
    const requiredOff = [
      'VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED',
      'VITE_DESKTOP_INTERLOCUTORS_ENABLED',
      'VITE_DESKTOP_TEXT_LANGUAGES_ENABLED',
      'VITE_DESKTOP_OPERATION_HISTORY_V1_ENABLED',
      'VITE_DESKTOP_FIELDWORK_PANELS_ENABLED',
      'VITE_DESKTOP_PARTICIPANTS_ENABLED',
      'VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED',
      'VITE_DESKTOP_ASSET_NAMING_ENABLED',
      'VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED',
      'VITE_DESKTOP_LANGUAGE_DISPLAY_ENABLED',
    ];
    for (const flag of requiredOff) {
      if (!new RegExp(`${flag}:\\s*['"]?(?:0|false)['"]?`).test(body)) {
        failures.push(`${ROLLBACK_JOB} must roll back ${flag} with 0 or false`);
      }
    }
  }

  const flowFlags = flagsIn(flow);
  if (flowFlags.length > 0) {
    failures.push(`desktop-project-flow.mjs must not set ${flowFlags.join(', ')}`);
  }

  const installerFlags = flagsIn(installer);
  if (installerFlags.length > 0) {
    failures.push(`${WINDOWS_INSTALLER} must not set ${installerFlags.join(', ')}`);
  }

  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const failures = checkDesktopDefaultFlags();
  if (failures.length > 0) {
    for (const failure of failures) console.error(`[check:desktop-default-flags] ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('[check:desktop-default-flags] default desktop jobs follow featureFlags.ts');
  }
}
