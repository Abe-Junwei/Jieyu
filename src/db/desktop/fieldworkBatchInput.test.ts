import { describe, expect, it } from 'vitest';
import { createDesktopClient } from './client';
import { desktopOperations } from './operationContract';
import type { BatchInput } from './fieldworkBatchTypes';

const read = desktopOperations['fieldwork.read'].check;
const check = desktopOperations['fieldwork.batch'].check;
const selection = { projectId: 'project', kind: 'asset' as const, ids: ['b', 'a', 'b'] };
const basis = { id: 'a', expectedRevision: 1, expectedGeneration: 2 };
const input: BatchInput = {
  projectId: 'project',
  kind: 'asset',
  operationId: 'op',
  targets: [basis],
  termRevisions: { g: 1 },
  patch: { genres: { action: 'add', values: ['g'] } },
};

describe('fieldwork batch contract', () => {
  it('uses explicit targets, deduplicates matching bases, rejects mixed or conflicting selections', () => {
    expect(read(selection).ids).toEqual(['a', 'b']);
    for (const invalid of [
      { ids: [] },
      { ids: ['a', ''] },
      { kind: 'project' },
      { ids: [{ kind: 'asset', id: 'a' }] },
      { viewScope: {} },
    ])
      expect(() => read({ ...selection, ...invalid })).toThrow();
    expect(check({ ...input, targets: [basis, basis] })).toEqual(input);
    for (const invalid of [
      { expectedRevision: 2 },
      { expectedGeneration: 3 },
      { id: 'b', kind: 'manuscript' },
      { id: 'b', expectedGeneration: -1 },
      { id: 'b', expectedRevision: 0.5 },
    ])
      expect(() => check({ ...input, targets: [basis, { ...basis, ...invalid }] })).toThrow();
  });
  it('normalizes repeated roles and terms to the same intent and drops keep', () => {
    const normalized = check({
      ...input,
      termRevisions: { r: 2, s: 1, g: 1 },
      patch: {
        people: {
          action: 'add',
          values: [
            { personId: 'p', roles: ['s', 'r'] },
            { personId: 'p', roles: ['s'] },
          ],
        },
        genres: { action: 'add', values: ['g', 'g'] },
        keywords: { action: 'keep' },
      },
    });
    expect(normalized.patch).toEqual({
      ...input.patch,
      people: { action: 'add', values: [{ personId: 'p', roles: ['r', 's'] }] },
    });
    expect(check(normalized)).toEqual(normalized);
  });
  it('requires exactly the referenced term revisions', () => {
    for (const termRevisions of [
      null,
      {},
      { g: 1, h: 1 },
      { h: 1 },
      { g: -1 },
      { g: Number.MAX_SAFE_INTEGER + 1 },
      { g: '1' },
    ])
      expect(() => check({ ...input, termRevisions })).toThrow();
  });
  it('rejects unknown fields, inline creation, empty replacements and out-of-scope operations', () => {
    for (const value of [
      { operationId: ' ' },
      { projectId: '' },
      { targets: [] },
      { viewScope: undefined },
      { newPeople: [] },
      { expectedAffectedUnitIds: [] },
      { kind: 'project' },
    ])
      expect(() => check({ ...input, ...value })).toThrow();
    const add = { action: 'add', values: ['g'] };
    for (const patch of [
      { languages: { action: 'replace', values: ['g'] } },
      { capture: add },
      { location: add },
      { extensions: {} },
      { newTerms: [] },
      { keywords: { action: 'remove', values: ['g'] } },
      { genres: { action: 'keep', values: [] } },
      { people: { action: 'replace', values: [] } },
      { keywords: { action: 'replace', values: [] } },
      { people: { action: 'replace', values: [{ personId: 'p' }] } },
      { people: { action: 'add', values: [{ personId: 'p', roles: [], permission: true }] } },
      { people: { action: 'add', values: [{ draftId: 'draft', roles: [] }] } },
    ])
      expect(() => check({ ...input, patch, termRevisions: {} })).toThrow();
  });
  it('recovers a lost reply via the batch receipt without a second write', async () => {
    const calls: string[] = [];
    const result = {
      projectId: 'project',
      kind: 'asset',
      changed: [basis],
      frameId: 'frame',
      selectedCount: 1,
      changedCount: 1,
    };
    const client = createDesktopClient({
      desktopCall: async (_session, method, args) => {
        calls.push(method);
        if (method === 'fieldwork.batch') throw new Error('lost reply');
        expect(args).toEqual({ operationId: 'op', kind: 'fieldworkBatch', payload: input });
        return { status: 'committed', result };
      },
    });
    const draft = structuredClone(input);
    const pending = client.editFieldworkBatch('session', draft);
    draft.targets[0]!.expectedRevision++;
    expect(await pending).toEqual(result);
    expect(calls).toEqual(['fieldwork.batch', 'units.inspectEdit']);
  });
});
it('reports failing patch fields', () => {
  for (const field of [
    'coordinates',
    'languages',
    'people',
    'genres',
    'keywords',
    'locationText',
    'capturePeriod',
  ]) {
    expect(() => check({ ...input, patch: { [field]: null } })).toThrow('patch.' + field);
  }
});
