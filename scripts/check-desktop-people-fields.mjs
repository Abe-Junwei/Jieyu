// Only existing format-50 references are allowed. No allowance survives a format change.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function retiredFields(file, text) {
  // "role" also belongs to messages, text layers, project languages and the new relationship tables.
  const general = text.replaceAll('workspace.annotation.addressee', '');
  const speakerSections = [
    ...text.matchAll(
      /CREATE TABLE speakers\s*\([\s\S]*?\n\);|function speakerPatch\([\s\S]*?\n\}|(?:tables\.)?speakers\.push\(\{[\s\S]*?\}\)/gi,
    ),
  ].map((m) => m[0]);
  const person = /\/(speakers|speakerFields)\.ts$/.test(file) ? text : speakerSections.join('\n');
  const matches = [
    ...general.matchAll(/\b(?:language_ids_json|addressee)\b/gi),
    ...person.matchAll(/\b(?:languageIds|role)\b/g),
    ...text.matchAll(
      /\bspeakers?\s*\.\s*(?:role|languageIds)\b|\b(?:SELECT|UPDATE|INSERT)\b(?=[^;'`"]*\bspeakers\b)[^;'`"]*?\brole\b/gi,
    ),
  ];
  return matches.length;
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = dir + '/' + entry.name;
    if (entry.isDirectory()) {
      if (!['__tests__', 'fixtures', 'node_modules', 'dist'].includes(entry.name))
        yield* sources(file);
    } else if (
      /\.[cm]?[jt]sx?$/.test(file) &&
      !/\.(test|spec|stories)\.|\/historyCoverage[.]/.test(file) &&
      (!file.startsWith('src/pages/') || /desktop/i.test(file))
    )
      yield file;
  }
}

export function inventory() {
  const counts = {};
  for (const dir of ['src/db/desktop', 'src/desktop', 'src/pages', 'electron'])
    for (const file of sources(dir)) {
      const n = retiredFields(file, readFileSync(file, 'utf8'));
      if (n) counts[file] = n;
    }
  return counts;
}

const legacy = {
  'src/db/desktop/catalogHistory.ts': 1,
  'src/db/desktop/languageRemoval.ts': 1,
  'src/db/desktop/operationContract.ts': 19,
  'src/db/desktop/projectExchange.ts': 3,
  'src/db/desktop/projectExchangeCatalog.ts': 2,
  'src/db/desktop/schema.ts': 12,
  'src/db/desktop/speakerFields.ts': 26,
  'src/db/desktop/speakers.ts': 15,
  'src/db/desktop/unitMerge.ts': 2,
  'src/db/desktop/unitMergeFingerprint.ts': 1,
  'src/db/desktop/unitRecordTransforms.ts': 7,
  'src/db/desktop/unitRecords.ts': 13,
  'src/db/desktop/unitSpan.ts': 4,
  'src/db/desktop/unitSplit.ts': 1,
  'src/db/desktop/unitSplitTextPlan.ts': 1,
  'src/db/desktop/units.ts': 7,
  'src/pages/DesktopPairedReadingCell.tsx': 2,
  'src/pages/DesktopRecordTransformFields.tsx': 1,
  'src/pages/DesktopUnitRecordDialog.tsx': 4,
  'src/pages/DesktopUntimedPendingGroups.tsx': 2,
  'src/pages/desktopSpeakerLanes.ts': 9,
  'src/pages/desktopTranscriptionMetadataTypes.ts': 2,
  'src/pages/desktopTranscriptionSpeakerMenuItem.ts': 8,
  'src/pages/useDesktopUnitRecord.tsx': 6,
};
export function differences(version, counts) {
  const expected = version === 50 ? legacy : {};
  return [...new Set([...Object.keys(counts), ...Object.keys(expected)])]
    .filter((file) => counts[file] !== expected[file])
    .map((file) => `${file}  expected ${expected[file] ?? 0}, found ${counts[file] ?? 0}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const schema = readFileSync('src/db/desktop/schema.ts', 'utf8');
  const version = Number(/export const DESKTOP_PROJECT_USER_VERSION = (\d+);/.exec(schema)?.[1]);
  if (!Number.isSafeInteger(version)) throw Error('Unknown desktop project version');
  const counts = inventory();
  const errors = differences(version, counts);
  if (errors.length) {
    console.error(
      '[desktop-people-fields] review retired speaker fields, remove obsolete allowances',
      ...errors,
    );
    process.exitCode = 1;
  } else
    console.log(
      `[desktop-people-fields] format ${version}, ${Object.keys(counts).length} legacy files`,
    );
}
