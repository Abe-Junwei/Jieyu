// Keep test harnesses, unused panels and type-only imports out of the renderer inventory.
import { rolldown } from 'rolldown';
import ts from 'typescript';
import { relative, resolve, sep } from 'node:path';
import { readFileSync } from 'node:fs';

export async function rendererSites(wrappers, keys) {
  const bundle = await rolldown({
    input: 'src/main.desktop.tsx',
    resolve: { alias: { '~': resolve('src') } },
    external: (id) =>
      (!id.startsWith('~/') && !id.startsWith('.') && !id.startsWith('/')) ||
      /\.(css|svg)$/.test(id),
    logLevel: 'silent',
  });
  const { output } = await bundle.generate({ format: 'es' }).finally(() => bundle.close());
  const files = output
    .flatMap((c) => (c.type === 'chunk' ? c.moduleIds : []))
    .map((f) => relative('.', f).split(sep).join('/'))
    .sort();
  const sites = new Map();
  const names = new Map([...wrappers].map(([k, v]) => [v, k]));
  for (const file of files.filter((f) => /^src\/(?!db\/).*\.tsx?$/.test(f))) {
    const tree = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(node) {
      if (ts.isTypeNode(node)) return;
      const k = ts.isPropertyAccessExpression(node)
        ? names.get(node.name.text)
        : ts.isStringLiteral(node) && keys.includes(node.text)
          ? node.text
          : null;
      if (k) {
        const pos = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        const arr = sites.get(k) ?? [];
        arr.push(file + ':' + pos);
        sites.set(k, arr);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return { sites, files };
}

// The preload delegates close handling to a separate module. Collect both IPC directions.
export function electronChannels(files) {
  const channels = new Map();
  for (const file of files.filter(
    (f) => /^electron\/.*\.ts$/.test(f) && !/\.(test|spec)\./.test(f),
  )) {
    const code = readFileSync(file, 'utf8');
    for (const match of code.matchAll(/['"`]+((?:desktop|storage|skeleton):[\w-]+)['"`]/g)) {
      if (!channels.has(match[1]))
        channels.set(match[1], file + ':' + code.slice(0, match.index).split('\n').length);
    }
  }
  return channels;
}

// Where a callback or a single handler serves several outcomes, require the
// scoped consumer as well. A shared wrapper alone cannot witness the branch.
export function checkConsumers(rows, files) {
  const checks = [
    ['notes.list/token notes.create/token', 'DesktopAnnotationPage.tsx', 'kind="token"'],
    ['notes.list/morpheme notes.create/morpheme', 'DesktopAnnotationPage.tsx', 'kind="morpheme"'],
    ['notes.list/node notes.create/node', 'DesktopAnalysisPage.tsx', "kind: 'analysis_node'"],
    [
      'notes.list/body notes.editUnits#batch/body notes.editUnits#batch/bodies',
      'useDesktopTranscriptionMetadataController.tsx',
      "note.anchorKind === 'unit_text'",
    ],
    [
      'participants.save#create/consent participants.save#edit/consent',
      'ParticipantFieldsConsent.tsx',
      'update({ consentStatus:',
    ],
    ['participants.save#create', 'useParticipantEditor.ts', 'client.saveParticipant('],
    [
      'project.metadata.update#membership/general',
      'useDesktopMetadataController.ts',
      'client.updateProjectMetadata(',
    ],
    ['speakers.list', 'ProjectParticipants.tsx', 'client.listSpeakers(sessionId)'],
    [
      'speakers.list/roster',
      'useDesktopTranscriptionLaneController.ts',
      "'speakers.list', { manuscriptId }",
    ],
    [
      'speakers.assign#recipients/add speakers.assign#recipients/remove',
      'InterlocutorPicker.tsx',
      "'remove' : 'add'",
    ],
    ['speakers.assign#recipients/audience', 'InterlocutorPicker.tsx', 'audience: kind'],
    [
      'units.split#direct/untimed',
      'useDesktopTranscriptionSplitController.tsx',
      'timeMs = textOnly ? null',
    ],
    ['units.list', 'useDesktopProjectReadQueries.ts', '.listUnits('],
    ['manuscripts.list', 'useDesktopDashboardController.ts', '.listManuscripts('],
  ];
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const [ids, name, needle] of checks) {
    const path = 'src/pages/' + name;
    const pos = readFileSync(path, 'utf8')
      .split('\n')
      .findIndex((line) => line.includes(needle));
    if (!files.includes(path) || pos < 0)
      throw Error('review changed desktop entry ' + path + ' ' + needle);
    for (const id of ids.split(' ')) {
      const row = byId.get(id);
      if (!row || row.status === 'excluded') throw Error('missing desktop task ' + id);
      const source = path + ':' + (pos + 1);
      if (!row.evidence.includes(source)) row.evidence += ' · ' + source;
    }
  }
}
