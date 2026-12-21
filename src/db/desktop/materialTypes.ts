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
  newPeople: { draftId: string; pseudonym: string; fieldValues: Record<string, unknown> }[];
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
