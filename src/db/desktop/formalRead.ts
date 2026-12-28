import { publicLabel } from './formalText';
import type Database from 'better-sqlite3';
import { listLayers } from './layers';
import { getManuscript, listManuscripts } from './manuscripts';
import { listSpeakers } from './speakers';
import { listUnits } from './units';

export class InvalidReadScope extends Error {}
export function publicTitle({ und }: Record<string, string>) {
  if (typeof und !== 'string' || !publicLabel.test(und)) throw new InvalidReadScope();
  return { und };
}

export type FormalScope = {
  command: 'manuscripts.list' | 'layers.list' | 'units.list' | 'speakers.list';
  manuscriptId?: string | undefined;
  layerId?: string | undefined;
};

// Call only after the caller's project grant is checked. Keep the desktop ordering,
// but never include draft text, media references, contact details or search aliases.
export function formalRows(db: InstanceType<typeof Database>, scope: FormalScope) {
  const { command, manuscriptId, layerId } = scope;
  if (
    Object.keys(scope).some((key) => !['command', 'manuscriptId', 'layerId'].includes(key)) ||
    (command !== 'units.list' && layerId !== undefined)
  )
    throw new InvalidReadScope();

  if (command === 'manuscripts.list') {
    if (manuscriptId !== undefined) throw new InvalidReadScope();
    return listManuscripts(db).map(({ id, title }) => ({ id, title: publicTitle(title) }));
  }
  if (
    manuscriptId !== undefined &&
    (typeof manuscriptId !== 'string' ||
      manuscriptId.trim() === '' ||
      manuscriptId.includes('\0') ||
      /[\uD800-\uDFFF]/u.test(manuscriptId) ||
      getManuscript(db, manuscriptId)?.deletedAt !== null)
  )
    throw new InvalidReadScope();

  if (command === 'speakers.list') {
    return listSpeakers(db, manuscriptId)
      .filter((person) => manuscriptId === undefined || person.manuscriptLastUsed !== undefined)
      .map(({ id, code, name }) => ({
        id,
        code: publicLabel.test(code) ? code : '',
        name: publicLabel.test(name) ? name : '',
      }));
  }
  if (manuscriptId === undefined) throw new InvalidReadScope();
  const layers = listLayers(db, manuscriptId);
  if (command === 'layers.list') return layers.map(({ id, name }) => ({ id, manuscriptId, name }));
  const active = new Set(layers.map(({ id }) => id));
  if (command !== 'units.list' || layerId === undefined || !active.has(layerId))
    throw new InvalidReadScope();

  return listUnits(db, layerId).map(({ id, layerId: source, text, startMs, endMs, speakerId }) => {
    // Association layers take their segment IDs from host layers. Never project a
    // host outside this manuscript, even if a damaged link points to a live layer.
    if (!active.has(source)) throw new InvalidReadScope();
    return { id, manuscriptId, layerId: source, text, startMs, endMs, speakerId };
  });
}
