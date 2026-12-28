import { expect, it } from 'vitest';
import { conversionFixture } from './historyCoverage.conversion';
import { fixture } from './historyCoverage.fixture';
import { formalNotes } from './formalNotes';
import { InvalidReadScope } from './formalRead';
import type { ContentNote } from './notes';
import type { Point } from './points';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';

it('isolates saved unit and text notes across linked layers after reopening', () => {
  const { f, input, commit } = conversionFixture();
  const { manuscriptId, inputLayerId: layerId } = input;
  const unitId = f.a.unit.id;
  const child = f.call<{ layerId: string }>('layers.convert', commit('convert')).layerId;
  const target = { manuscriptId, layerId, unitId };
  f.call('notes.create', {
    id: 'unit',
    anchor: { kind: 'unit', unitId, view: 'waveform' },
    category: 'todo',
    content: { default: 'saved', zh: '备注' },
    provenance: { actorType: 'human', method: 'manual', createdAt: '2026-01-01T00:00:00.000Z' },
  });
  const body = (textLayerId: string, id: string) => {
    const { textId } = f.call<{ textId: string }>('units.record.get', { unitId, textLayerId });
    f.call('notes.create', {
      id,
      anchor: { kind: 'unit_text', unitTextId: textId },
      content: { und: id },
    });
    return textId;
  };
  const other = body(child, 'translated');
  const own = body(layerId, 'host');
  f.call('notes.create', {
    id: 'detached',
    anchor: { kind: 'unit', unitId },
    content: { und: 'private-detached' },
  });
  f.db.prepare("UPDATE notes SET attachment='detached' WHERE id='detached'").run();
  f.reopen();
  const notes = f.call<ContentNote[]>('notes.list', { unitId, manuscriptId, attachment: 'active' });
  expect(notes).toHaveLength(3);
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const unit = formalNotes(db, 'notes.list', target);
    expect(unit).toMatchObject([
      { id: 'unit', view: 'waveform', category: 'todo', content: { default: 'saved', zh: '备注' } },
    ]);
    expect(unit[0]).not.toHaveProperty('provenance');
    const translated = formalNotes(db, 'notes.list', { ...target, layerId: child, kind: 'body' });
    const host = formalNotes(db, 'notes.list', { ...target, kind: 'body' });
    expect(translated).toMatchObject([
      { unitTextId: other, layerId: child, content: { und: 'translated' } },
    ]);
    expect(host).toMatchObject([{ unitTextId: own, layerId, content: { und: 'host' } }]);
    expect([...host, ...translated, ...unit].map((n) => n.id)).toEqual(notes.map((n) => n.id));
  });
});

it('matches active desktop points in time order at manuscript and layer scope', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice(11);
  const layerId = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'pt',
    name: { und: 'Event' },
    tierType: 'time-aligned',
    contentType: 'point',
  }).id;
  for (const timeMs of [800, 200]) f.call('points.create', { layerId, timeMs, label: 'clap' });
  f.reopen();
  const desktop = f.call<Point[]>('points.list', { manuscriptId });
  expect(desktop.map((p) => p.timeMs)).toEqual([200, 800]);
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const points = formalNotes(db, 'points.list', { manuscriptId, layerId });
    expect(points).toEqual(desktop);
    expect(formalNotes(db, 'points.list', { manuscriptId })).toEqual(desktop);
    expect(formalNotes(db, 'points.list', { manuscriptId: f.b.scope.slice(11) })).toEqual([]);
  });
});

it('rejects invalid anchors and foreign or retired layers', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice(11);
  const { id: unitId, layerId } = f.a.unit;
  const scope = { manuscriptId, layerId, unitId };
  const reject = (command: string, args: Record<string, string>) =>
    expect(() => formalNotes(f.db, command, args)).toThrow(InvalidReadScope);
  reject('points.list', { manuscriptId, layerId });
  reject('points.list', { manuscriptId, unitId });
  reject('notes.list', { ...scope, kind: 'token' });
  reject('notes.list', { ...scope, attachment: 'any' });
  reject('notes.list', { ...scope, unitId: f.b.unit.id });
  reject('notes.list', { ...scope, layerId: f.b.unit.layerId, kind: 'body' });
  reject('notes.list', { ...scope, manuscriptId: f.b.scope.slice(11) });
  f.db
    .prepare("UPDATE layers SET deleted_at='2026-01-01',retain_until='2026-01-08' WHERE id=?")
    .run(layerId);
  reject('notes.list', scope);
  f.db
    .prepare("UPDATE manuscripts SET deleted_at='2026-01-01',retain_until='2026-01-08' WHERE id=?")
    .run(manuscriptId);
  reject('points.list', { manuscriptId });
});
