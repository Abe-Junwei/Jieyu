// Retired desktop fields. The separate EAF/browser vocabulary is not a desktop schema allowance.
import ts from 'typescript';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

function positions(file, text) {
  const offsets = new Set();
  const collect = (part, pattern, start = 0) => {
    for (const match of part.matchAll(pattern)) offsets.add(start + match.index);
  };
  // Keep offsets unchanged when ignoring labels and presentation-only attributes.
  const body = text.replace(
    /workspace\.annotation\.addressee|timeline-annotation-addressee|data-person-role="addressee"/g,
    (s) => ' '.repeat(s.length),
  );
  collect(body, /\b(?:language_ids_json|addressee|onSetAddressee|SpeakerRole)\b/gi);
  const fields = /\b(?:languageIds|role)\b/g;
  if (/\/(speakers|speakerFields)\.ts$/.test(file)) collect(body, fields);
  else
    for (const m of body.matchAll(
      /CREATE TABLE speakers\s*\([\s\S]*?\n\);|function speakerPatch\([\s\S]*?\n\}|(?:tables\.)?speakers\.push\(\{[\s\S]*?\}\)/gi,
    ))
      collect(m[0], fields, m.index);
  if (/\bspeakers?\b|patchSpeaker/.test(body) && /\b(?:role|languageIds)\b/.test(body)) {
    const source = ts.createSourceFile(file, body, ts.ScriptTarget.Latest, true);
    const speaker = (node) =>
      /(?:^|\.)speakers?(?:(?:\?\.)?\[[^\]]+\])?(?:\??\.revisions)?$/.test(
        node.getText(source).replace(/\s/g, ''),
      );
    function visit(node) {
      const access = ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node);
      if (access && speaker(node.expression)) {
        const key = ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
        if (key) collect(key.getText(source), fields, key.getStart(source));
      }
      if (
        ts.isCallExpression(node) &&
        (/\bpatchSpeaker$/.test(node.expression.getText(source)) ||
          node.arguments.some(
            (arg) => ts.isStringLiteralLike(arg) && arg.text === 'speakers.patch',
          ))
      ) {
        for (const arg of node.arguments)
          if (ts.isObjectLiteralExpression(arg))
            collect(arg.getText(source), fields, arg.getStart(source));
      }
      if (
        ts.isVariableDeclaration(node) &&
        ts.isObjectBindingPattern(node.name) &&
        node.initializer &&
        speaker(node.initializer)
      )
        collect(node.name.getText(source), fields, node.name.getStart(source));
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  // Quotes may enclose SQL identifiers or values before the relevant column.
  for (const m of body.matchAll(/\b(?:SELECT|UPDATE|INSERT|REPLACE)\b[^;`]+/gi)) {
    if (/\bspeakers\b/i.test(m[0])) collect(m[0], /\brole\b/gi, m.index);
  }
  return [...offsets].sort((a, b) => a - b);
}

export function retiredFields(file, text) {
  return positions(file, text).length;
}

export function describeFields(file, text) {
  const hits = positions(file, text);
  if (!hits.length) return null;
  const lines = [];
  let start = 0;
  const rows = text.split('\n');
  let line = 0;
  for (const index of hits) {
    while (index >= start + rows[line].length + 1) {
      start += rows[line++].length + 1;
    }
    if (lines.at(-1) !== line + 1) lines.push(line + 1);
  }
  // Bind the reviewed uses to their source, not their line numbers or just their count.
  const context = lines.map((n) => {
    let before = n - 2,
      after = n;
    while (before >= 0 && !rows[before].trim()) before--;
    while (after < rows.length && !rows[after].trim()) after++;
    return [rows[before]?.trim(), rows[n - 1].trim(), rows[after]?.trim()];
  });
  const signature = createHash('sha256').update(JSON.stringify(context)).digest('hex').slice(0, 20);
  return { count: hits.length, signature, lines };
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = dir + '/' + entry.name;
    if (entry.isDirectory()) {
      if (
        !['__tests__', 'fixtures', 'node_modules', 'dist'].includes(entry.name) &&
        !['src/test', 'src/i18n'].includes(file)
      )
        yield* sources(file);
    } else if (
      /\.[cm]?[jt]sx?$/.test(file) &&
      !/\.(test|spec|stories|fixture)\.|\/historyCoverage[.]/.test(file)
    )
      yield file;
  }
}

export function inventory() {
  const found = {};
  for (const dir of ['src', 'electron'])
    for (const file of sources(dir)) {
      const match = describeFields(file, readFileSync(file, 'utf8'));
      if (match && otherFormats[file] !== match.signature) found[file] = match;
    }
  return found;
}

// Only these exact existing browser and interchange uses are out of scope.
const otherFormats = {
  'src/components/transcription/UnitRecordFields.tsx': 'ba8e446675ee3bc88b0c',
  'src/db/types.ts': '19c10f1ff743b51a02cc',
  'src/hooks/importExport/useImportExport.ts': 'd757289f398796e8503b',
  'src/pages/annotation/AnnotationDocumentTools.tsx': 'fbd79d8c6b4ae0a1e3f5',
  'src/pages/annotation/AnnotationIgtRow.tsx': '5347304b84d7e5b506ee',
  'src/pages/annotation/AnnotationIgtUnitExtras.tsx': 'ec3c2b00f7b75e9e8847',
  'src/pages/annotation/annotationIgtRows.ts': 'b69db6caeb060165d1e8',
  'src/pages/annotation/saveAnnotationUnitMeta.ts': '8997a8ff9242da7da3ba',
  'src/pages/useAnnotationUnitMetaController.ts': '7ecca9ad23c904e42565',
  'src/services/eaf/eafTypes.ts': 'd9e63c825c04a60129cd',
  'src/utils/eafTierPick.ts': 'd5d3e4c5dd8c3b431c74',
  'src/utils/eafTierRole.ts': 'c33ff7ef929b7ce4b1fa',
  'src/utils/timelineUnitMapping.ts': 'f8a1aa6036ada50ac8ad',
};

// Review each diff against the owning flow before changing an expected signature.
const legacy = {
  'src/components/TimelineAnnotationItem.tsx': '33dad37594e623372cab',
  'src/components/TimelineSegmentRecordMarks.tsx': '411271a5c731ec4004b3',
  'src/db/desktop/catalogHistory.ts': '3954abe745275f1f652b',
  'src/db/desktop/languageRemoval.ts': '65b3c69a663023465476',
  'src/db/desktop/operationContract.ts': '40556873b19db34843b9',
  'src/db/desktop/projectExchange.ts': '57de0ba99394223fba02',
  'src/db/desktop/projectExchangeCatalog.ts': '0213def5d825c882f7ec',
  'src/db/desktop/schema.ts': '05d8b37d4e4e8eabd678',
  'src/db/desktop/speakerFields.ts': 'ff7901d82f3a42bde2b7',
  'src/db/desktop/speakers.ts': '6e280ea3675e408b73a7',
  'src/db/desktop/unitMerge.ts': '1776b060a9fdb2f734a9',
  'src/db/desktop/unitMergeFingerprint.ts': '0559faf60e67391d6611',
  'src/db/desktop/unitRecordTransforms.ts': 'f0d2828d1f2a774829f3',
  'src/db/desktop/unitRecords.ts': '49d7fd7c92082b905a59',
  'src/db/desktop/unitSpan.ts': '433f237c60428da6e890',
  'src/db/desktop/unitSplit.ts': '7403e44a2de2546b84d9',
  'src/db/desktop/unitSplitTextPlan.ts': '6cff659b971a9b3743a6',
  'src/db/desktop/units.ts': '6854ad43f4b3bc60ce84',
  'src/pages/DesktopPairedReadingCell.tsx': '9129a6d19b6b03951eca',
  'src/pages/DesktopRecordTransformFields.tsx': 'a47810b776daee9624a5',
  'src/pages/DesktopUnitRecordDialog.tsx': 'c2e0e2932ea37b5aed2e',
  'src/pages/DesktopUntimedPendingGroups.tsx': 'a0ae454a7692f398c080',
  'src/pages/desktopSpeakerLanes.ts': '71d8c43cf2a82ca57aba',
  'src/pages/desktopTranscriptionMetadataTypes.ts': '1c369a38f3a0f43a8597',
  'src/pages/desktopTranscriptionSpeakerMenuItem.ts': 'e939313cb586a5951b26',
  'src/pages/useDesktopUnitRecord.tsx': 'a8fb2b3bfe0ca75b0c39',
  'src/pages/useSpeakerMenuSnapshot.ts': '395fe9610a426685f875',
};

export function differences(version, found) {
  const expected = version === 50 ? legacy : {};
  return [...new Set([...Object.keys(found), ...Object.keys(expected)])]
    .sort()
    .filter(
      (file) =>
        !Object.hasOwn(expected, file) || !found[file] || found[file].signature !== expected[file],
    )
    .map((file) =>
      found[file]
        ? `${file}:${found[file].lines.join(',')} (${found[file].count} matches, ${found[file].signature})`
        : `${file} remove obsolete allowance`,
    );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const schema = readFileSync('src/db/desktop/schema.ts', 'utf8');
  const version = Number(/export const DESKTOP_PROJECT_USER_VERSION = (\d+);/.exec(schema)?.[1]);
  if (!Number.isSafeInteger(version)) throw Error('Unknown desktop project version');
  const found = inventory();
  const errors = differences(version, found);
  if (errors.length) {
    console.error(
      '[desktop-people-fields] review retired speaker fields, remove obsolete allowances\n' +
        errors.join('\n'),
    );
    process.exitCode = 1;
  } else
    console.log(
      `[desktop-people-fields] format ${version}, ${Object.keys(found).length} legacy files`,
    );
}
