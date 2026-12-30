import { editInputs } from '../../db/desktop/sharedEditInputs';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { runCli } from './runCli';
import { desktopOperations, readQueries } from '../../db/desktop/operationContract';
import { checkedEdit, editWrites } from '../../db/desktop/standaloneEdits';

const env = { version: '1', systemLocale: 'en-US', logs: '', userData: '' };
function schema(id: string) {
  const result = runCli(['schema', id, '--json'], env);
  expect(result.exitCode, id).toBe(0);
  return JSON.parse(result.stdout).capability;
}

// Inspect the actual return type of check, including named interfaces and union members.
// UI guards cannot be supplied by a CLI caller. Other differences require explicit review.
function inputs() {
  const file = 'src/db/desktop/operationContract.ts';
  const program = ts.createProgram([file], {
    strict: true,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ESNext,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const decl = program
    .getSourceFile(file)!
    .statements.filter(ts.isVariableStatement)
    .flatMap((s) => s.declarationList.declarations)
    .find((x) => x.name.getText() === 'desktopOperations')!;
  const ops = checker.getTypeAtLocation(decl);
  return (method: string) => {
    const op = ops.getProperty(method)!;
    const fn = checker.getTypeOfSymbolAtLocation(op, decl).getProperty('check')!;
    const sig = checker.getTypeOfSymbolAtLocation(fn, decl).getCallSignatures()[0]!;
    const input = checker.getReturnTypeOfSignature(sig);
    return new Set(
      (input.isUnion() ? input.types : [input])
        .flatMap((t) => t.getProperties().map((p) => p.name))
        .filter((k) => !['viewBasis', 'viewScope', 'expectedAffectedUnitIds'].includes(k)),
    );
  };
}
type Shape = { properties?: Record<string, unknown>; anyOf?: Shape[]; oneOf?: Shape[] };
function fields(s: Shape): string[] {
  return [
    ...Object.keys(s.properties ?? {}),
    ...(s.oneOf ?? []).flatMap(fields),
    ...(s.anyOf ?? []).flatMap(fields),
  ];
}
function delta(desktop: Set<string>, shape: Shape) {
  const cli = new Set(fields(shape));
  const omitted = [...desktop].filter((k) => !cli.has(k)).sort();
  const extra = [...cli]
    .filter(
      (k) => !desktop.has(k) && !['command', 'projectId', 'project', 'limit', 'cursor'].includes(k),
    )
    .sort();
  return omitted.length || extra.length ? { omitted, extra } : undefined;
}

it('flags a desktop-only optional field even with unchanged task counts', () => {
  expect(delta(new Set(['id', 'cascade']), { properties: { id: {} } })).toEqual({
    omitted: ['cascade'],
    extra: [],
  });
});

it('reviews top-level projections for all registered project reads and independent writes', () => {
  const keys = inputs();
  const differences: Record<string, unknown> = {};
  const checked = new Set<string>();
  for (const [method, spec] of Object.entries(desktopOperations)) {
    if (!spec.query && !spec.standaloneWrite) continue;
    const id =
      spec.query?.id ??
      editWrites.find((x) => x.command === method)?.id ??
      (
        {
          'speakers.create': 'cli.speakerCreate',
          'participants.save': 'cli.participantCreate',
        } as Record<string, string>
      )[method];
    if (!id) throw Error('Unmapped CLI operation ' + method);
    checked.add(id);
    const d = delta(keys(method), schema(id).inputSchema);
    if (d) differences[method] = 'desktop: ' + d.omitted.join(',') + ' | cli: ' + d.extra.join(',');
  }
  expect(checked).toEqual(
    new Set([
      ...readQueries.filter((q) => q.command !== 'workspace.filterSegments').map((q) => q.id),
      ...editWrites.map((q) => q.id),
      'cli.speakerCreate',
      'cli.participantCreate',
    ]),
  );
  expect(differences).toMatchInlineSnapshot(`
   {
     "assets.catalog": "desktop: assetId,deleted | cli: kind",
     "assets.link": "desktop: information | cli: ",
     "assets.reminder": "desktop:  | cli: acknowledged",
     "assets.targets": "desktop: offset,targetId | cli: ",
     "catalog.getLanguage": "desktop: id | cli: languageId",
     "customFields.searchReferences": "desktop: offset,selected | cli: ",
     "layers.clearLaneLocks": "desktop: speakerIds | cli: manuscriptId,speakerId",
     "layers.conversionOptions": "desktop: inputLayerId | cli: layerId,manuscriptId",
     "layers.create": "desktop: orthographyId,parentId | cli: ",
     "layers.listLanguageMembers": "desktop: id | cli: layerId,manuscriptId",
     "layers.metadata.get": "desktop: id | cli: layerId,manuscriptId",
     "layers.metadata.update": "desktop: baseline | cli: editRevision",
     "layers.previewConversion": "desktop: inputLayerId,locateBlocked,page | cli: layerId",
     "layers.replaceLaneLocks": "desktop: locks | cli: laneIndex,manuscriptId,speakerId",
     "layers.setHosts": "desktop: linkTypes | cli: ",
     "manuscripts.metadata.get": "desktop: id | cli: manuscriptId",
     "metadata.languageUses": "desktop: id,kind,objectLanguages,workingLanguages | cli: ids,manuscriptId,role",
     "naming.preview": "desktop: candidateId | cli: filename",
     "notes.create": "desktop: id,provenance | cli: ",
     "notes.list": "desktop: anchorKind,attachment,nodeId | cli: kind",
     "orthographies.update": "desktop: remove | cli: ",
     "participants.detail": "desktop: id | cli: participantId",
     "participants.directory": "desktop:  | cli: group,query",
     "participants.save": "desktop: action,basis,data,id | cli: fieldValues,fields,languages,newRoles,projectRoles",
     "points.create": "desktop: id | cli: ",
     "project.metadata.get": "desktop: id | cli: ",
     "project.metadata.update": "desktop: expectedGeneration | cli: ",
     "recordings.list": "desktop:  | cli: manuscriptId",
     "recordings.listTargets": "desktop:  | cli: manuscriptId",
     "recordings.planTranscription": "desktop:  | cli: manuscriptId",
     "units.language.get": "desktop: textLayerId | cli: layerId,manuscriptId",
     "units.language.mark": "desktop: basis | cli: revision,textId",
     "units.list": "desktop:  | cli: manuscriptId",
     "units.previewFrameEdges": "desktop: time | cli: manuscriptId,timeMs",
     "units.record.get": "desktop: includeForms,textLayerId | cli: layerId,manuscriptId",
     "units.record.update": "desktop: includeForms | cli: ",
     "units.setCertainty": "desktop:  | cli: layerId",
     "units.setManySkipProcessing": "desktop:  | cli: layerId",
     "units.setSkipProcessing": "desktop:  | cli: layerId",
   }
 `);
}, 30000);

it.each(editWrites.map((spec) => [spec.command, spec.id] as const))(
  'parses the published %s example using the production write adapter',
  (command, id) => {
    const { examples } = schema(id);
    const request = JSON.parse(JSON.stringify(examples.valid));
    const { projectId, ...expected } = request;
    const action = checkedEdit(command, request);
    expect(action).toMatchObject({ method: command, projectId });
    // These eight projections are intentional. Assert the full resulting object,
    // including nested defaults, so dropping a field cannot pass by parsing alone.
    switch (command) {
      case 'units.setSkipProcessing':
      case 'units.setManySkipProcessing':
      case 'units.setCertainty':
        expect(action).toMatchObject({ layerId: expected.layerId });
        delete expected.layerId;
        break;
      case 'assets.reminder':
        expect(() => checkedEdit(command, { ...request, acknowledged: false })).toThrow();
        delete expected.acknowledged;
        break;
      case 'assets.link':
        expected.information = { purposeNote: null, additionalRestriction: null };
        break;
      case 'bridges.create':
      case 'bridges.update':
        expected.sampleCases = [];
        break;
      case 'layers.metadata.update':
        expected.baseline = expected.editRevision;
        delete expected.editRevision;
        break;
    }
    expect(action.input).toStrictEqual(expected);
    expect(() => checkedEdit(command, examples.invalid)).toThrow();
  },
);

// Require a populated example for every optional shared field too. A new key
// cannot silently disappear inside a desktop normalizer or a CLI projection.
const shared = {
  createPoint: 'points.create',
  movePoint: 'points.move',
  labelPoint: 'points.updateLabel',
  setHosts: 'layers.setHosts',
  clearHosts: 'layers.clearHosts',
  place: 'layers.place',
  skip: 'units.setSkipProcessing',
  skipMany: 'units.setManySkipProcessing',
  certainty: 'units.setCertainty',
} as const satisfies Record<keyof typeof editInputs, (typeof editWrites)[number]['command']>;

it.each(Object.entries(shared))('round trips all shared fields of %s', (key, method) => {
  const { id } = editWrites.find((s) => s.command === method)!;
  const request = { ...schema(id).examples.valid, ...(key === 'setHosts' ? { append: true } : {}) };
  const shape = editInputs[key as keyof typeof editInputs];
  const body = Object.fromEntries(Object.keys(shape.shape).map((k) => [k, request[k]]));
  expect(Object.values(body)).not.toContain(undefined);
  const expected = shape.parse(body);
  expect(desktopOperations[method].check(body)).toEqual(expected);
  const action = checkedEdit(method, JSON.parse(JSON.stringify(request)));
  expect(action.input).toEqual({ ...expected, operationId: request.operationId });
  expect(() => checkedEdit(method, { ...request, viewBasis: 'private' })).toThrow();
});
