// Join live RPC declarations and handlers to the existing history audit. This is a review
// boundary, not a second history policy or a claim that each handler already supports 51.
import { readFileSync } from 'node:fs';
import { historyHandlers, operationPolicies } from './desktop-history-inventory.mjs';

const groups = {
  directory: [
    'participants.directory',
    'participants.detail',
    'participants.save',
    'speakers.list',
    'speakers.create',
    'speakers.patch',
    'speakers.redeliver',
    'metadata.languageUses',
    'metadata.languageRemoval',
    'project.metadata.update',
    'customFields.searchReferences',
    'customFields.locateValues',
  ],
  identities: [
    'speakers.assign',
    'speakers.clear',
    'speakers.createAndAssign',
    'units.record.get',
    'units.record.update',
    'units.get',
    'units.list',
    'units.previewViewEdit',
    'layers.listLaneLocks',
    'layers.replaceLaneLocks',
    'layers.clearLaneLocks',
  ],
  structure: [
    'layers.delete',
    'layers.restore',
    'manuscripts.previewSourceAlignmentCompletion',
    'manuscripts.completeSourceAlignment',
    'units.create',
    'units.createUntimed',
    'units.untimedInsertPreview',
    'units.saveAndNext',
    'units.autoSegment',
    'units.splitPreview',
    'units.split',
    'units.mergePreview',
    'units.merge',
    'units.deletePreview',
    'units.deleteManyPreview',
    'units.delete',
    'units.deleteMany',
    'units.reorder',
    'units.assignTime',
    'units.clearAlignment',
    'recordings.planTranscription',
    'recordings.transcribe',
    'modelRuns.accept',
  ],
  replay: [
    'history.state',
    'history.readSummary',
    'history.undo',
    'history.redo',
    'history.jump',
    'history.drop',
    'units.inspectEdit',
    'units.undo',
    'units.redo',
    'units.undoText',
    'units.dropUndo',
    'units.dropRedo',
  ],
  exchange: [
    'exchange.previewImport',
    'exchange.importFile',
    'exchange.releaseImport',
    'exchange.exportJyt',
    'exchange.exportJym',
    'exchange.exportManuscript',
    'manuscripts.delete',
    'manuscripts.restore',
    'manuscripts.purge',
  ],
};

export function loadCutoverSources() {
  const read = (file) => readFileSync(file, 'utf8');
  const files = ['src/db/desktop/desktopCall.ts', 'src/db/desktop/exchangeCommands.ts'];
  return {
    policies: operationPolicies(read('src/db/desktop/operationContract.ts')),
    handlers: historyHandlers(Object.fromEntries(files.map((file) => [file, read(file)]))).handlers,
    manifest: JSON.parse(read('scripts/desktop-history-coverage.json')),
  };
}

export function cutoverRoutes({ policies, handlers, manifest }) {
  const rows = [];
  const seen = new Set();
  for (const [group, methods] of Object.entries(groups))
    for (const method of methods) {
      if (seen.has(method)) throw Error('duplicate cutover method ' + method);
      seen.add(method);
      const handler = handlers[method];
      const scenarios = manifest.methods[method];
      if (!policies[method] || !handler || !scenarios?.length)
        throw Error('missing cutover route ' + method);
      if (new Set(scenarios).size !== scenarios.length)
        throw Error('duplicate cutover scenario ' + method);
      for (const key of scenarios) {
        const policy =
          key === 'recordings.transcribe|write|desktop:call' ||
          key === 'layers.delete|purge|desktop:call'
            ? 'preserve'
            : policies[method];
        const entry = manifest.cases[key];
        if (
          !entry ||
          entry.method !== method ||
          key !== [method, entry.branch, entry.entry].join('|') ||
          !entry.test ||
          entry.writer !== handler.writer ||
          entry.expectedPolicy !== policy ||
          entry.status !== 'verified'
        )
          throw Error('review cutover scenario ' + key);
        const decision = manifest.decisions.find(
          (d) =>
            d.id === entry.decisionId && d.kind === 'policy' && d.key === key && d.after === policy,
        );
        if (
          (entry.decisionId ||
            policy === 'preserve' ||
            method === 'speakers.createAndAssign' ||
            key === 'exchange.importFile|annotation|desktop:call') &&
          !decision
        )
          throw Error('missing history decision ' + key);
        rows.push({
          group,
          method,
          scenario: key,
          contract: policies[method],
          policy,
          decision: decision?.id,
          writer: handler.writer,
          calls: handler.calls,
          test: entry.test,
        });
      }
    }
  for (const [key, entry] of Object.entries(manifest.cases))
    if (seen.has(entry.method) && !manifest.methods[entry.method].includes(key))
      throw Error('unlinked cutover scenario ' + key);
  // Catch new names as well as aliases that dispatch to existing identity writers.
  for (const method of new Set([...Object.keys(policies), ...Object.keys(handlers)])) {
    if (seen.has(method)) continue;
    if (
      /^(?:speakers|participants|people|interlocutors|addressees|recipients|exchange|history|units\.record)\.|LaneLocks$/.test(
        method,
      ) ||
      /\b(?:createSpeaker|createDirectorySpeaker|editDirectorySpeaker|assignSpeaker|clearSpeaker|updateUnitRecord|importForeignFile)\b/.test(
        handlers[method]?.calls ?? '',
      )
    )
      throw Error('unclassified cutover route ' + method);
  }
  return rows;
}
