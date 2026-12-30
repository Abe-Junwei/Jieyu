import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DESKTOP_METHODS_AT_5fbc66f8 } from './operationCatalog.baseline';
import { clearsHistory, desktopOperations } from './operationContract';

const contractSource = readFileSync(
  fileURLToPath(new URL('./operationContract.ts', import.meta.url)),
  'utf8',
);
const clientSource = readFileSync(fileURLToPath(new URL('./client.ts', import.meta.url)), 'utf8');

describe('desktop operation contract', () => {
  it('allows empty split text and preserves whitespace', () => {
    const check = desktopOperations['units.split'].check;
    expect(check({ unitId: 'u', time: 500, rawInput: '' }).rawInput).toBe('');
    expect(check({ unitId: 'u', time: 500, rawInput: ' a ' }).rawInput).toBe(' a ');
    expect(() => check({ unitId: 'u', time: 500, rawInput: 0 })).toThrow();
  });

  it('rejects retired allocation payloads for split and merge', () => {
    expect(() =>
      desktopOperations['units.split'].check({
        unitId: 'u',
        time: 500,
        rawInput: '',
        assetAllocations: [],
      }),
    ).toThrow();
    expect(() =>
      desktopOperations['units.merge'].check({ keepId: 'a', removeId: 'b', assetAllocations: [] }),
    ).toThrow();
  });

  it('stays free of main-process modules, and the client imports only its type', () => {
    const imports = contractSource.split(/\r?\n/).filter((line) => line.startsWith('import '));
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports)
      expect(
        line.startsWith('import type ') ||
          line.includes("from './desktopInputChecks'") ||
          line.endsWith("from './sharedEditInputs';"),
      ).toBe(true);
    const shared = readFileSync(new URL('./sharedEditInputs.ts', import.meta.url), 'utf8');
    expect(shared).not.toMatch(/node:|better-sqlite3/);
    expect(
      shared
        .split(/\r?\n/)
        .filter((line) => line.startsWith('import ') && !line.startsWith('import type ')),
    ).toEqual([
      "import { z } from 'zod';",
      "import { publicIdentifier, publicLabel } from './formalText';",
    ]);
    expect(readFileSync(new URL('./formalText.ts', import.meta.url), 'utf8')).not.toMatch(
      /node:|better-sqlite3|^import (?!type )/m,
    );
    const checks = readFileSync(
      fileURLToPath(new URL('./desktopInputChecks.ts', import.meta.url)),
      'utf8',
    );
    expect(checks).not.toMatch(/node:|better-sqlite3/);
    expect(
      checks
        .split(/\r?\n/)
        .filter((line) => line.startsWith('import ') && !line.startsWith('import type ')),
    ).toEqual([
      "import { normalizePrefix, normalizePresetName } from './namingRules';",
      "import { checkMaterialEdit } from './materialInput';",
      "import { isParticipantYears } from '../../desktop/participantYears';",
      "import { capturePeriod } from './capturePeriod';",
      "import { parseCustomFieldReferences } from './customFieldValidation';",
    ]);
    expect(
      readFileSync(fileURLToPath(new URL('./materialInput.ts', import.meta.url)), 'utf8'),
    ).not.toMatch(/node:|better-sqlite3|^import (?!type )/m);
    expect(
      readFileSync(fileURLToPath(new URL('./fieldworkBatchInput.ts', import.meta.url)), 'utf8'),
    ).not.toMatch(/node:|better-sqlite3|^import (?!type )/m);
    expect(
      readFileSync(fileURLToPath(new URL('./namingRules.ts', import.meta.url)), 'utf8'),
    ).not.toMatch(/node:|better-sqlite3|^import /m);
    const years = readFileSync(
      fileURLToPath(new URL('../../desktop/participantYears.ts', import.meta.url)),
      'utf8',
    );
    expect(years).not.toMatch(/node:|better-sqlite3|^import /m);
    expect(contractSource).not.toContain('better-sqlite3');
    expect(contractSource).not.toContain('node:fs');
    expect(clientSource).toContain("import type { DesktopOperations } from './operationContract'");
    expect(clientSource).not.toContain('desktopOperations');
  });

  it('keeps the current unknown-field checks', () => {
    expect(() => desktopOperations['project.get'].check({ extra: 1 })).toThrow(
      'desktop call field extra is not supported',
    );
    expect(() =>
      desktopOperations['layers.create'].check({
        manuscriptId: 'm',
        key: 'tx',
        name: { zh: '转写' },
        tierType: 'time-aligned',
        contentType: 'transcription',
        extra: 1,
      }),
    ).toThrow('desktop call field extra is not supported');
    const basis = {
      baseBody: '',
      baseTextId: 't',
      baseFormRevision: 1,
      baseLayerLanguageBasis: 'a'.repeat(64),
      baseRole: 'transcription',
      basisNeedsReview: false,
    };
    expect(
      desktopOperations['units.updateText'].check({
        unitId: 'u',
        text: 'ta',
        draftBasis: basis,
        extra: 1,
      }),
    ).toEqual({ unitId: 'u', text: 'ta', draftBasis: basis });
    expect(() => desktopOperations['units.updateText'].check({ unitId: 'u', text: 'ta' })).toThrow(
      'text edit is not prepared',
    );
    expect(() =>
      desktopOperations['media.finishCleanup'].check({ id: 'm', operationId: 'op', extra: 1 }),
    ).toThrow('desktop call field extra is not supported');
    expect(desktopOperations['project.get'].undo).toBe('read');
    expect(desktopOperations['layers.create'].undo).toBe('undoable');
    expect(desktopOperations['units.updateText'].undo).toBe('replace-on-success');
    expect(desktopOperations['media.finishCleanup'].undo).toBe('preserve');
  });

  it('keeps reopen outside the catalog and registers keys added after 5fbc66f8', () => {
    const desktopCallSource = readFileSync(
      fileURLToPath(new URL('./desktopCall.ts', import.meta.url)),
      'utf8',
    );
    const contract = [
      ...sliceBetween(contractSource, 'export const desktopOperations = {', '\n};').matchAll(
        /^\s+'([a-zA-Z0-9.]+)': spec/gm,
      ),
    ].map((match) => match[1] ?? '');
    expect(desktopCallSource).toContain("method === 'reopen'");
    expect(desktopCallSource).not.toContain('const METHODS');
    expect(unique(DESKTOP_METHODS_AT_5fbc66f8)).toEqual([...DESKTOP_METHODS_AT_5fbc66f8]);
    expect(unique(contract)).toEqual(contract);
    expect(contract).not.toContain('reopen');
    const addedAfterSnapshot = [
      'naming.list',
      'naming.previewManuscript',
      'naming.previewFile',
      'naming.preview',
      'naming.edit',
      'assets.previewPurge',
      'assets.purge',
      'assets.previewDelete',
      'assets.delete',
      'assets.restore',
      'assets.reminder',
      'assets.reminders',
      'assets.inspect',
      'assets.preview',
      'assets.releasePreview',
      'assets.reconnect',
      'assets.import',
      'assets.candidate',
      'assets.cancelImport',
      'assets.get',
      'assets.targets',
      'assets.uses',
      'assets.catalog',
      'assets.manuscriptAttachments',
      'assets.list',
      'assets.patch',
      'assets.link',
      'assets.linkPatch',
      'assets.unlink',
      'customFields.searchReferences',
      'exchange.releaseImport',
      'exchange.previewImport',
      'metadata.languageUses',
      'metadata.languageRemoval',
      'project.location',
      'project.metadata.get',
      'project.metadata.update',
      'manuscripts.metadata.get',
      'manuscripts.metadata.update',
      'history.state',
      'history.readSummary',
      'history.jump',
      'history.drop',
      'history.undo',
      'history.redo',
      'project.overview',
      'layers.listLinks',
      'attachments.finishCleanup',
      'attachments.read',
      'manuscripts.retime',
      'media.listDeleted',
      'sources.create',
      'units.discardTextDraft',
      'units.inspectTextSave',
      'units.putTextDraft',
      'units.readTextDraft',
      'units.prepareTextEdit',
      'units.language.get',
      'units.language.mark',
      'units.moveEdge',
      'units.moveSharedBoundary',
      'units.moveUnit',
      'units.delete',
      'units.deleteMany',
      'units.deleteManyPreview',
      'units.deletePreview',
      'imports.reconcile',
      'units.inspectEdit',
      'units.dropUndo',
      'units.dropRedo',
      'units.redo',
      'units.putTimeDraft',
      'units.readTimeDraft',
      'units.discardTimeDraft',
      'units.record.get',
      'units.record.update',
      'units.setSkipProcessing',
      'units.setManySkipProcessing',
      'units.setCertainty',
      'notes.editUnits',
      'materialTerms.remove',
      'fieldwork.read',
      'fieldwork.batch',
      'material.options',
      'participants.directory',
      'participants.detail',
      'participants.save',
      'speakers.createAndAssign',
      'layers.conversionOptions',
      'layers.previewConversion',
      'layers.convert',
      'layers.listLanguageMembers',
      'layers.metadata.get',
      'layers.metadata.preview',
      'layers.metadata.update',
      'layers.rename',
      'layers.setHeight',
      'layers.setStyle',
      'layers.listLaneLocks',
      'layers.replaceLaneLocks',
      'layers.clearLaneLocks',
      'speakers.clear',
      'layers.move',
      'layers.delete',
      'layers.listDeleted',
      'layers.restore',
      'layers.previewHosts',
      'layers.setHosts',
      'layers.clearHosts',
      'layers.place',
      'recordings.createPair',
      'recordings.attach',
      'recordings.detach',
      'recordings.read',
      'recordings.list',
      'recordings.listTargets',
      'recordings.planTranscription',
      'recordings.transcribe',
      'units.assignTime',
      'units.autoSegment',
      'units.saveAndNext',
      'units.untimedInsertPreview',
      'units.createUntimed',
      'units.reorder',
      'units.clearAlignmentPreview',
      'units.clearAlignment',
      'manuscripts.createText',
      'manuscripts.createConfigured',
      'manuscripts.attachMediaPreview',
      'manuscripts.attachMedia',
      'manuscripts.readSourceAlignment',
      'manuscripts.beginSourceAlignment',
      'manuscripts.saveSourceAlignment',
      'manuscripts.cancelSourceAlignment',
      'manuscripts.previewSourceAlignmentCompletion',
      'manuscripts.completeSourceAlignment',
      'units.clearSourceRangeReview',
      'manuscripts.detachMedia',
      'manuscripts.detachMediaPreview',
      'units.mergePreview',
      'units.splitPreview',
      'units.previewViewEdit',
      'units.previewFrameEdges',
      'points.create',
      'points.updateLabel',
      'points.move',
      'points.delete',
      'points.get',
      'points.list',
    ];
    for (const key of addedAfterSnapshot) {
      expect(DESKTOP_METHODS_AT_5fbc66f8).not.toContain(key);
      expect(contract).toContain(key);
    }
    const removedByAdr0122 = ['manuscripts.rollbackTimeMapping', 'manuscripts.setTimeMapping'];
    expect(unique(['reopen', ...contract, ...removedByAdr0122]).sort()).toEqual(
      unique([...DESKTOP_METHODS_AT_5fbc66f8, ...addedAfterSnapshot]).sort(),
    );
    expect(Object.keys(desktopOperations).sort()).toEqual([...contract].sort());
  });
});

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`missing ${start}`);
  return source.slice(from + start.length, to);
}

function unique(keys: readonly string[]): string[] {
  return [...new Set(keys)];
}

it('requires an explicit decision for every operation that interrupts history', () => {
  expect(desktopOperations['customFields.purgeDefinition'].undo).toBe('history');
  expect(desktopOperations['manuscripts.purge'].undo).toBe('history');
  expect(desktopOperations['manuscripts.delete'].undo).toBe('undoable');
  expect(desktopOperations['manuscripts.restore'].undo).toBe('undoable');
  expect(desktopOperations['media.delete'].undo).toBe('undoable');
  expect(desktopOperations['media.restoreRegistered'].undo).toBe('undoable');
  expect(desktopOperations['media.reregister'].undo).toBe('undoable');
  const migrated = [
    'analysis.apply',
    'analysis.segmentWords',
    'analysis.segmentMorphemes',
    'analysis.import',
    'analysis.accept',
    'analysis.restore',
    'analysis.split',
    'analysis.merge',
  ] as const;
  for (const method of migrated) expect(desktopOperations[method].undo).toBe('undoable');
  const expected: string[] = [];
  expect(
    Object.entries(desktopOperations)
      .filter(([, spec]) => clearsHistory(spec.undo))
      .map(([method]) => method)
      .sort(),
  ).toEqual(expected.sort());
});

it('publishes only explicitly projected CLI branches, never raw handlers or write claims', async () => {
  const { cliResults, resolveCliResult } = await import('./operationContract');
  expect(
    Object.entries(desktopOperations)
      .filter(([, s]) => s.cliProjection)
      .map(([k, s]) => [k, s.cliProjection?.id]),
  ).toEqual([
    ['project.overview', 'cli.inspect'],
    ['exchange.exportJyt', 'cli.exportJyt'],
    ['exchange.exportJym', 'cli.exportJym'],
  ]);
  expect(desktopOperations['project.get'].cliProjection).toBeUndefined();
  expect(desktopOperations['speakers.create'].cliProjection).toBeUndefined();
  expect(resolveCliResult('cli', 'speakers.create')).toBeUndefined();
  expect(resolveCliResult('cli', 'cli.fakeWrite')).toBeUndefined();
  expect(resolveCliResult('cli', 'project.overview')).toBeUndefined();
  expect(resolveCliResult('mcp', 'cli.inspect')).toBeUndefined();
  expect(resolveCliResult('desktop', 'cli.exportJyt')).toBeUndefined();
  expect(resolveCliResult('cli', 'cli.inspect')?.branch).toBe('counts');
  expect(Object.isFrozen(cliResults) && cliResults.every(Object.isFrozen)).toBe(true);
});
