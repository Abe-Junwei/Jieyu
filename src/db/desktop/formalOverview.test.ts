import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import { formalOverview } from './formalOverview';
import { InvalidReadScope } from './formalRead';
import type { ProjectOverview } from './projectOverview';

it('matches reopened desktop overview progress without recording identity or transcription text', () => {
  const f = fixture();
  f.call('units.updateText', { unitId: f.a.unit.id, text: 'private-body' });
  f.call('units.updateText', { unitId: f.b.unit.id, text: '　' });
  f.reopen();
  const desktop = f.call<ProjectOverview>('project.overview');
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db, folder) => {
    const rows = formalOverview(db, 'project.overview', {}, folder);
    expect(rows).toHaveLength(1);
    const item = rows[0]!;
    expect(item.project).toEqual(desktop.project);
    expect(item.progress).toEqual(desktop.progress);
    expect(item.progress.counts).toEqual({ filled: 2, total: 3, percent: 66 });
    expect(item.recordings).toEqual(desktop.recordings);
    expect(item.languageDirectory).toEqual(desktop.languageDirectory);
    expect(item.contentCounts).toEqual(desktop.contentCounts);
    expect(item.manuscripts).toEqual(
      desktop.manuscripts.map(({ recording, ...row }) => ({
        ...row,
        recordingAvailability: recording?.availability ?? null,
      })),
    );
    const json = JSON.stringify(item);
    expect(json).not.toContain(desktop.manuscripts[0]!.recording!.id);
    expect(json).not.toMatch(/private-body|audio\.wav|relpath|filename/);
    expect(() => formalOverview(db, 'project.overview', { id: 'other' }, folder)).toThrow(
      InvalidReadScope,
    );
  });
});
