// Isolated command surface. The caller never supplies SQL, row snapshots or history payloads.
import type Database from 'better-sqlite3';
import type { ImportRows } from './project-people-import.probe';
export type Db = InstanceType<typeof Database>;
export interface Step {
  ids: string[];
  holds: string[];
  units?: string[];
  fullLayer?: boolean;
  reverse: () => Step;
}
export type ProfileFields = {
  code?: string;
  name?: string | null;
  pseudonym?: string | null;
  phone?: string | null;
  birthYear?: number | null;
  schoolYears?: number | null;
  residenceYears?: number | null;
  projectRoles?: string[] | null;
  catalogLanguages?: string[];
};
export type ProfileCommand =
  | { action: 'create'; fields: ProfileFields }
  | { action: 'edit'; id: string; fields: ProfileFields }
  | { action: 'delete'; id: string };
export type Change =
  | { kind: 'speaker'; person: string | null }
  | { kind: 'add' | 'remove'; person: string }
  | { kind: 'range'; range: 'everyone' | 'unknown' | null };
export type Assignment = {
  action: 'assign';
  manuscript: string;
  roots: string[];
  change: Change;
  confirm: boolean;
};
export type CreateAndAssign = {
  action: 'createAndAssign';
  manuscript: string;
  roots: string[];
  fields: ProfileFields;
};
export type Transform = {
  action: 'transform';
  manuscript: string;
  roots: string[];
  operation:
    | { kind: 'split'; at: number; to: 'left' | 'right' | 'both' }
    | { kind: 'merge'; use: 'same' | 'left' | 'right' }
    | { kind: 'remove' };
};
export type Command = ProfileCommand | Assignment | CreateAndAssign | Transform | ImportRows;

function shape(value: unknown, keys: string[], partial = false) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    (!partial && keys.length !== Object.keys(value).length) ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    throw Error('invalid shape');
}
function identifier(id: unknown) {
  if (typeof id !== 'string' || !id.trim() || id.includes('\0')) throw Error('invalid id');
}
function ids(value: string[]) {
  if (!Array.isArray(value) || new Set(value).size !== value.length) throw Error('invalid ids');
  for (const id of value) identifier(id);
}
export function validate(input: Command) {
  switch (input.action) {
    case 'importRows': {
      shape(input, ['action', 'assetId', 'languageId', 'people', 'rows']);
      identifier(input.assetId);
      identifier(input.languageId);
      if (!Array.isArray(input.people) || !Array.isArray(input.rows) || !input.rows.length)
        throw Error('invalid import');
      const bindings = new Map<string, string>();
      for (const item of input.people) {
        identifier(item.source);
        if (bindings.has(item.source)) throw Error('duplicate source');
        if ('existing' in item) {
          shape(item, ['source', 'existing']);
          identifier(item.existing);
          bindings.set(item.source, 'id:' + item.existing);
        } else {
          shape(item, ['source', 'create']);
          shape(item.create, ['name']);
          identifier(item.create.name);
          bindings.set(item.source, 'new:' + item.source);
        }
      }
      const used = new Set<string>();
      for (const row of input.rows) {
        shape(row, ['start', 'end', 'text', 'speaker', 'recipients']);
        if (
          !Number.isSafeInteger(row.start) ||
          !Number.isSafeInteger(row.end) ||
          row.start < 0 ||
          row.end <= row.start ||
          typeof row.text !== 'string' ||
          row.text.includes('\0')
        )
          throw Error('invalid row');
        ids(row.recipients);
        const people = new Set<string>();
        for (const key of [row.speaker, ...row.recipients]) {
          const target = bindings.get(key);
          if (!target || people.has(target)) throw Error('unresolved or conflicting person');
          people.add(target);
          used.add(key);
        }
      }
      if (used.size !== bindings.size) throw Error('unused binding');
      break;
    }
    case 'transform': {
      shape(input, ['action', 'manuscript', 'roots', 'operation']);
      identifier(input.manuscript);
      ids(input.roots);
      const op = input.operation;
      if (input.roots.length !== (op.kind === 'merge' ? 2 : 1)) throw Error('invalid selection');
      switch (op.kind) {
        case 'split':
          shape(op, ['kind', 'at', 'to']);
          if (!Number.isSafeInteger(op.at) || !['left', 'right', 'both'].includes(op.to))
            throw Error('invalid split');
          break;
        case 'merge':
          shape(op, ['kind', 'use']);
          if (!['left', 'right', 'same'].includes(op.use)) throw Error('invalid merge');
          break;
        case 'remove':
          shape(op, ['kind']);
          break;
        default:
          throw Error('invalid transform');
      }
      break;
    }
    case 'createAndAssign':
      shape(input, ['action', 'manuscript', 'roots', 'fields']);
      identifier(input.manuscript);
      ids(input.roots);
      if (!input.roots.length) throw Error('invalid selection');
      validate({ action: 'create', fields: input.fields });
      break;
    case 'create':
    case 'edit': {
      shape(input, input.action === 'edit' ? ['action', 'id', 'fields'] : ['action', 'fields']);
      if (input.action === 'edit') identifier(input.id);
      const f = input.fields;
      shape(
        f,
        [
          'code',
          'name',
          'pseudonym',
          'phone',
          'birthYear',
          'schoolYears',
          'residenceYears',
          'projectRoles',
          'catalogLanguages',
        ],
        true,
      );
      for (const key of Object.keys(f) as (keyof ProfileFields)[]) {
        if (f[key] === undefined) throw Error('invalid field');
        switch (key) {
          case 'projectRoles':
            if (f.projectRoles !== null) ids(f.projectRoles!);
            break;
          case 'catalogLanguages':
            ids(f.catalogLanguages!);
            break;
          case 'code':
            identifier(f.code);
            break;
          case 'birthYear':
            if (f[key] !== null && (!Number.isSafeInteger(f[key]) || Number(f[key]) < 0))
              throw Error('invalid number');
            break;
          case 'schoolYears':
          case 'residenceYears':
            if (
              f[key] !== null &&
              (typeof f[key] !== 'number' || !(f[key] >= 0 && f[key] <= Number.MAX_SAFE_INTEGER))
            )
              throw Error('invalid number');
            break;
          default:
            if (f[key] !== null && (typeof f[key] !== 'string' || f[key]?.includes('\0')))
              throw Error('invalid text');
        }
      }
      break;
    }
    case 'delete':
      shape(input, ['action', 'id']);
      identifier(input.id);
      break;
    case 'assign': {
      shape(input, ['action', 'manuscript', 'roots', 'change', 'confirm']);
      ids(input.roots);
      identifier(input.manuscript);
      if (
        !input.roots.length ||
        typeof input.confirm !== 'boolean' ||
        (input.confirm && input.roots.length !== 1)
      )
        throw Error('invalid selection');
      const c = input.change;
      if (c.kind === 'range') {
        shape(c, ['kind', 'range']);
        if (c.range !== null && c.range !== 'unknown' && c.range !== 'everyone')
          throw Error('invalid range');
      } else {
        shape(c, ['kind', 'person']);
        if (!['speaker', 'add', 'remove'].includes(c.kind)) throw Error('invalid change');
        if (c.kind !== 'speaker' || c.person !== null) identifier(c.person);
      }
      break;
    }
    default:
      throw Error('invalid action');
  }
}
