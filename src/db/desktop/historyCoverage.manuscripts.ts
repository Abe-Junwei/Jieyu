import { change } from './historyCoverage.layers';
import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

function removed() {
  const f = fixture(),
    id = f.c.scope.slice(11);
  f.call('manuscripts.delete', { id });
  return { f, id };
}
export const coverageScenarios = {
  'manuscripts.delete|retained|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const c = change(
      f,
      { id, expectedGeneration: 0 },
      () => f.call<{ alreadyDeleted: boolean }>('manuscripts.previewDelete', { id }).alreadyDeleted,
      true,
      'manuscriptLifecycle',
    );
    expect(verify(c.effect)).toMatchObject({ id, lifecycleGeneration: 1 });
    c.replay(() => f.call('manuscripts.delete', c.effect.input));
    expect(f.call('manuscripts.listDeleted')).toMatchObject([{ id, lifecycleGeneration: 3 }]);
  },
  'manuscripts.restore|retained|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    f.call('manuscripts.delete', { id });
    const reminder = f.call('manuscripts.showReminder', { id });
    const c = change(
      f,
      { id },
      () => f.call<{ alreadyDeleted: boolean }>('manuscripts.previewDelete', { id }).alreadyDeleted,
      false,
      'manuscriptLifecycle',
    );
    expect(verify(c.effect)).toMatchObject({ id, lifecycleGeneration: 2 });
    const saved = c.effect.capture();
    f.call('manuscripts.restore', c.effect.input);
    expect(c.effect.capture()).toEqual(saved);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-restore'));
    expect(f.call('manuscripts.listDeleted')).toMatchObject([reminder]);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-delete'));
    expect(f.call('manuscripts.listDeleted')).toEqual([]);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-delete'));
    expect(f.call('manuscripts.listDeleted')).toMatchObject([reminder]);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-restore'));
    f.reopen();
    expect(f.call('manuscripts.listDeleted')).toEqual([]);
    expect(f.call('manuscripts.previewDelete', { id })).toMatchObject({
      lifecycleGeneration: 6,
      alreadyDeleted: false,
    });
  },

  'manuscripts.list|active|desktop:call': (verify) => {
    const { f, id } = removed();
    const active = verify(readEffect(f));
    expect(active).toHaveLength(2);
    expect(active).toEqual(
      expect.arrayContaining(
        [f.a, f.b].map((item) =>
          expect.objectContaining({ id: item.scope.slice(11), mediaId: f.media.id }),
        ),
      ),
    );
    expect(f.call('manuscripts.listDeleted')).toMatchObject([{ id }]);
  },
  'manuscripts.listDeleted|retained|desktop:call': (verify) => {
    const { f, id } = removed();
    expect(verify(readEffect(f))).toMatchObject([
      {
        id,
        mediaId: f.media.id,
        lifecycleGeneration: 1,
        deletedAt: expect.any(String),
        retainUntil: expect.any(String),
      },
    ]);
    expect(f.call('manuscripts.previewDelete', { id })).toMatchObject({ alreadyDeleted: true });
  },
  'manuscripts.previewDelete|linked|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    expect(verify(readEffect(f, { id }))).toMatchObject({
      id,
      alreadyDeleted: false,
      lifecycleGeneration: 0,
      running: false,
      mediaId: f.media.id,
      mediaRelpath: 'audio.wav',
    });
    expect(f.call('manuscripts.listDeleted')).toEqual([]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;

it('does not hide shared media when a second manuscript has been restored', () => {
  const f = fixture(),
    id = f.a.scope.slice(11);
  f.call('media.delete', { id: f.media.id });
  f.call('manuscripts.restore', { id });
  f.call('manuscripts.restore', { id: f.b.scope.slice(11) });
  const before = f.histories();
  expect(() => f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-first-restore'))).toThrow(
    /stale/,
  );
  expect(f.histories()).toEqual(before);
  expect(f.call('media.list')).toMatchObject([{ id: f.media.id }]);
  expect(f.call('manuscripts.list')).toHaveLength(2);
  f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-other-restore'));
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-first-restore'));
  expect(f.call('media.list')).toEqual([]);
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-media-delete'));
  expect(f.call('manuscripts.list')).toHaveLength(3);
});
