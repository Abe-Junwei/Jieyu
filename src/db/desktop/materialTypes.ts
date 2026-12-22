export type MaterialTarget = { kind: 'asset' | 'manuscript'; id: string };
export type MaterialTerm = {
  id: string;
  kind: 'role' | 'genre' | 'keyword';
  label: string;
  revision: number;
  builtin: boolean;
};
export type MaterialPerson = { personId: string; roles: string[] };
export type MaterialRelations = { people: MaterialPerson[]; genres: string[]; keywords: string[] };
export type MaterialEdit = MaterialRelations & {
  newPeople: {
    draftId: string;
    name?: string;
    pseudonym: string;
    definitionRevisions: Record<string, number>;
    fieldValues: Record<string, unknown>;
  }[];
  newTerms: { draftId: string; kind: MaterialTerm['kind']; label: string }[];
  termRevisions: Record<string, number>;
};
export type MaterialOptions = {
  sourceError?: boolean;
  terms: MaterialTerm[];
  timeline: MaterialPerson[];
  source: null | {
    assetId: string;
    revision: number;
    generation: number;
    people: MaterialPerson[];
  };
  revision: number;
  generation: number;
};

export type MaterialReceipt = {
  people: Record<string, { id: string; revisions: Record<string, number> }>;
  terms: Record<string, string>;
};

// Single-item forms replace each changed collection as a whole. Check both
// sides of that replacement, never terms from unrelated collections.
export function replacementTerms(before: MaterialRelations, edit: MaterialEdit) {
  const terms = new Set<string>();
  const sorted = (ids: string[]) => [...ids].sort();
  const roster = (rows: MaterialPerson[]) =>
    rows.map((p) => JSON.stringify([p.personId, sorted(p.roles)])).sort();
  if (JSON.stringify(roster(before.people)) !== JSON.stringify(roster(edit.people))) {
    for (const row of [...before.people, ...edit.people])
      for (const role of row.roles) terms.add(role);
  }
  for (const field of ['genres', 'keywords'] as const) {
    if (JSON.stringify(sorted(before[field])) !== JSON.stringify(sorted(edit[field]))) {
      for (const id of [...before[field], ...edit[field]]) terms.add(id);
    }
  }
  for (const { draftId } of edit.newTerms) terms.delete(draftId);
  return terms;
}
