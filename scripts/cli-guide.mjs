// Reverse check from documented workflows. These are references, not extra tasks
// or a claim that an entire E2E suite ran.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const links = [
  ['history.jump', 'operation-history'],
  ['media.playback', 'playback-scroll'],
  ['units.updateText', 'paired-reading transcription-inline-save-reopen workspace-save-retry'],
  ['media.replay', 'replay-controls'],
  ['units.autoSegment', 'vad-desktop'],
  [
    'session.saveClose',
    'save-close-reopen save-explicit-close-reopen-en-us save-explicit-close-reopen-zh-cn',
  ],
  ['session.view', 'dense-timeline'],
  [
    'creation.create',
    'from-empty-practice-import-reopen creation-language-groups project-language-selection',
  ],
  ['session.discardClose', 'workspace-save-discard'],
  ['units.inspectTextSave', 'workspace-save-unknown'],
  [
    'help.view',
    'guide-updates-baseline guide-updates-lifecycle guide-updates-context transcription-visual-reading',
  ],
  ['layers.create', 'transcription-layer-orthography'],
  ['points.create', 'transcription-points'],
  ['notes.editUnits#batch', 'transcription-metadata'],
  ['units.setManySkipProcessing', 'transcription-processing-speakers'],
  ['units.setCertainty', 'transcription-menu-scope'],
  ['units.split#direct', 'transcription-split transcription-split-ui transcription-visual-capture'],
  ['units.merge', 'transcription-merge transcription-merge-ui'],
  ['units.merge/untimed', 'untimed-merge'],
  ['units.moveEdge', 'transcription-edge transcription-edge-drag'],
  ['workspace.filterSegments', 'transcription-speaker-filter'],
  ['recordings.attach', 'transcription-oral'],
  ['layers.setHosts', 'transcription-layer-hosts transcription-layer-drag'],
  ['layers.replaceLaneLocks', 'transcription-lanes'],
  ['manuscripts.createConfigured#roles', 'untimed-text-manuscript'],
  ['units.assignTime', 'untimed-alignment-queue'],
  ['assets.import#standalone', 'project-assets-library'],
  ['assets.link', 'project-assets-associations'],
  ['manuscripts.createConfigured#named', 'material-source-selection'],
  ['assets.manuscriptAttachments', 'manuscript-attachments'],
  ['speakers.assign#recipients/add', 'interlocutor-assignment'],
  ['participants.save#create', 'participant-profiles'],
  [
    'participants.save#localProof',
    'participant-proof participant-proof-png participant-proof-playback',
  ],
  ['project.overview', 'desktop-offline'],
  ['session.close', 'project-close'],
  ['project.metadata.get', 'project-info-workspace'],
  ['catalog.updateLanguage#place', 'project-language-distribution'],
  ['assets.patch#languages', 'asset-language-binding'],
  ['units.language.mark', 'text-languages text-languages-edit-basis'],
];

export function checkGuide(rows) {
  const { scenarios } = JSON.parse(readFileSync('user-guide/guide.json', 'utf8'));
  const index = new Map(rows.map((row) => [row.id, row]));
  const mapped = [];
  for (const [id, names] of links) {
    const row = index.get(id);
    assert(row, 'unknown guide task ' + id);
    mapped.push(...names.split(' '));
    row.evidence += ' · 指南 ' + names;
  }
  for (const scenario of scenarios)
    assert(existsSync(scenario.testFile), 'missing guide test ' + scenario.id);
  assert.deepEqual(mapped.sort(), scenarios.map((s) => s.id).sort(), 'guide scenario drift');
}
