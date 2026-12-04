// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { openProject } from '../db/desktop/openProject';
import { createConfiguredProject, createConfiguredManuscript } from '../db/desktop/projectCreation';
import { createDefinition, readFieldValue } from '../db/desktop/customFields';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  openDesktopSession,
  resetDesktopSessions,
  requireDesktopSession,
} from '../db/desktop/projectSession';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopLayerCreation } from './useDesktopLayerCreation';
import type { DesktopReadHost } from '../desktop/projectReadHost';
const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  forgetOpenProjectSession();
  delete (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop;
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});
function setup(multiple = false, lost = false) {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-layer-gate-'));
  roots.push(folder);
  const project = openProject(folder);
  const members = (multiple ? ['a', 'b'] : ['a']).map((languageId) => ({
    languageId,
    orthographyId: null,
  }));
  createConfiguredProject(project.db, {
    encodingVersion: 1,
    operationId: 'project',
    projectId: 'p',
    authorizedTarget: folder,
    title: { und: 'Project' },
    fieldValues: {},
    objectLanguages: members,
    workingLanguages: [members[0]!],
    newLanguages: members.map((m) => ({
      draftId: m.languageId,
      definition: {
        name: { und: m.languageId === 'a' ? 'Karang' : 'Chinese' },
        sourceType: 'user-custom',
      },
    })),
  });
  const manuscript = createConfiguredManuscript(project.db, {
    encodingVersion: 1,
    operationId: 'manuscript',
    title: { und: 'Text' },
    mode: 'text',
    mediaId: null,
    layerName: { und: 'Initial' },
    defaultLanguageId: 'a',
    layerLanguages: members,
    objectLanguages: members,
    workingLanguages: [members[0]!],
    newLanguages: [],
    fieldValues: {},
    layerFieldValues: {},
  }).manuscript;
  const field = multiple
    ? createDefinition(project.db, {
        targetType: 'layer',
        name: { und: 'Rank' },
        fieldType: 'number',
        required: true,
      })
    : null;
  project.close();
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  let drop = lost;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (id, method, args) => {
      const result = await callDesktopSession(id, method, args);
      if (drop && (method === 'layers.create' || method === 'units.inspectEdit'))
        throw new Error('lost');
      return result;
    },
  };
  (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop = host;
  const refresh = vi.fn(async () => undefined);
  function Harness() {
    const model = useDesktopLayerCreation({
      sessionId,
      manuscriptId: manuscript.id,
      desktopCall: host.desktopCall,
      refresh,
    });
    return (
      <>
        <button
          onClick={() =>
            void model.create(
              {
                manuscriptId: manuscript.id,
                key: 'extra',
                name: { und: 'Extra' },
                tierType: 'time-aligned',
                contentType: 'transcription',
              },
              'object',
            )
          }
        >
          Add layer
        </button>
        {model.dialog}
      </>
    );
  }
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </LocaleProvider>,
  );
  return {
    folder,
    sessionId,
    field,
    refresh,
    allow: () => {
      drop = false;
    },
  };
}
it('creates directly when the manuscript has exactly one language and no required fields', async () => {
  const f = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
  await waitFor(() => expect(f.refresh).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    requireDesktopSession(f.sessionId)
      .db.prepare("SELECT language_id FROM layers WHERE key='extra'")
      .get(),
  ).toEqual({ language_id: 'a' });
});
it('requires the default and enabled fields, then resolves a lost reply without creating twice', async () => {
  const f = setup(true, true);
  fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  await waitFor(() =>
    expect(
      screen.getByLabelText('Default language (choose one)').getAttribute('aria-invalid'),
    ).toBe('true'),
  );
  expect(
    requireDesktopSession(f.sessionId).db.prepare("SELECT id FROM layers WHERE key='extra'").all(),
  ).toEqual([]);
  fireEvent.change(screen.getByLabelText('Default language (choose one)'), {
    target: { value: 'b' },
  });
  fireEvent.change(screen.getByLabelText('Rank (required)'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  await waitFor(() => expect((check as HTMLButtonElement).disabled).toBe(false));
  f.allow();
  fireEvent.click(check);
  await waitFor(() => expect(f.refresh).toHaveBeenCalledTimes(1));
  resetDesktopSessions();
  const project = openProject(f.folder);
  const rows = project.db.prepare("SELECT id,language_id FROM layers WHERE key='extra'").all() as {
    id: string;
    language_id: string;
  }[];
  expect(rows).toHaveLength(1);
  expect(rows[0]!.language_id).toBe('b');
  expect(readFieldValue(project.db, f.field!.id, 'layer', rows[0]!.id)).toBe(0);
  project.close();
});
