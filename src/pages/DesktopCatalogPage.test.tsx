import { createOrthography } from '../db/desktop/catalog';
// @vitest-environment jsdom
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { releaseAllProjectLocks } from '../desktop/skeleton/projectLock';
import {
  forgetOpenProjectSession,
  rememberOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LocaleProvider } from '../i18n';
import { DesktopCatalogPage } from './DesktopCatalogPage';

const roots: string[] = [];

afterEach(() => {
  cleanup();
  delete (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop;
  forgetOpenProjectSession();
  resetDesktopSessions();
  releaseAllProjectLocks();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

function hostFor(methods: string[]): DesktopReadHost {
  return {
    projectReadEnabled: true,
    chooseDesktopFolder: () => Promise.reject(new Error('catalog must not choose a folder')),
    desktopCall: (id, method, args) => {
      methods.push(method);
      return Promise.resolve(callDesktopSession(id, method, args));
    },
    desktopMediaUrl: () => Promise.reject(new Error('catalog must not request media')),
  };
}

function renderCatalog(
  sessionId: string,
  section: 'language' | 'orthography' | 'bridge' | 'structure',
  methods: string[],
) {
  rememberOpenProjectSession(sessionId);
  (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop = hostFor(methods);
  return render(
    <LocaleProvider locale="en-US">
      <MemoryRouter>
        <DesktopCatalogPage
          host={(globalThis as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop}
          section={section}
        />
      </MemoryRouter>
    </LocaleProvider>,
  );
}

function openFolder(): { folder: string; sessionId: string } {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-desktop-catalog-'));
  roots.push(folder);
  return { folder, sessionId: openDesktopSession(folder, [folder]).sessionId };
}

function seedLanguage(sessionId: string): { id: string } {
  return callDesktopSession(sessionId, 'catalog.ensureProjectDefinition', {
    name: { zh: 'Example' },
    sourceType: 'built-in-reviewed',
    iso6393: 'eng',
  }) as { id: string };
}

describe('DesktopCatalogPage', () => {
  it.each(['language', 'orthography', 'bridge', 'structure'] as const)(
    'asks to open a project on %s when no session is open',
    (section) => {
      (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop = hostFor([]);
      render(
        <LocaleProvider locale="en-US">
          <MemoryRouter>
            <DesktopCatalogPage
              host={(globalThis as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop}
              section={section}
            />
          </MemoryRouter>
        </LocaleProvider>,
      );
      expect(screen.getByRole('link', { name: 'Open folder' }).getAttribute('href')).toBe(
        '/desktop-project',
      );
    },
  );

  it('does not open the old lexicon or structural workspace', () => {
    const page = readFileSync(join(process.cwd(), 'src/pages/DesktopCatalogPage.tsx'), 'utf8');
    expect(page.includes("from '../db")).toBe(false);
    expect(page.includes('lift') || page.includes('attachment')).toBe(false);
    expect(page.includes('StructuralProfileWorkspacePage')).toBe(false);
    expect(page.includes('LanguageMetadataWorkspacePage')).toBe(false);
  });

  it('saves a language name from the desktop route and reads it back after reopen', async () => {
    const { folder, sessionId } = openFolder();
    const language = seedLanguage(sessionId);
    const methods: string[] = [];
    const view = renderCatalog(sessionId, 'language', methods);

    fireEvent.change(await screen.findByRole('textbox', { name: 'Language name' }), {
      target: { value: 'Sample' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    expect(await screen.findByRole('button', { name: 'Sample' })).toBeTruthy();
    expect(methods).toContain('catalog.updateLanguage');
    expect(methods).not.toContain('lexicon.saveEntry');

    view.unmount();
    resetDesktopSessions();
    const reopened = openDesktopSession(folder, [folder]);
    expect(
      callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: language.id }),
    ).toMatchObject({
      name: { zh: 'Sample' },
    });
    renderCatalog(reopened.sessionId, 'language', []);
    expect(await screen.findByRole('button', { name: 'Sample' })).toBeTruthy();
  });

  it.each(['language', 'orthography'] as const)(
    'refuses a stale %s draft after a directory edit',
    async (section) => {
      const { folder, sessionId } = openFolder();
      const language = seedLanguage(sessionId);
      const scheme = createOrthography(requireDesktopSession(sessionId).db, {
        languageId: language.id,
        name: { en: 'Initial' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      }) as { id: string };
      const view = renderCatalog(sessionId, section, []);
      const isLanguage = section === 'language';
      const field = await screen.findByRole('textbox', {
        name: isLanguage ? 'Language name' : 'Script',
      });
      fireEvent.change(field, { target: { value: isLanguage ? 'Old draft' : 'Cyrl' } });
      if (isLanguage)
        callDesktopSession(sessionId, 'catalog.updateLanguage', {
          id: language.id,
          expectedRevision: 0,
          change: { action: 'profile', fields: {}, rename: { locale: 'zh', value: 'New name' } },
        });
      else
        callDesktopSession(sessionId, 'orthographies.update', {
          id: scheme.id,
          expectedRevision: 0,
          scriptTag: 'Arab',
        });
      fireEvent.click(
        screen.getByRole('button', { name: isLanguage ? 'Save language' : 'Save orthography' }),
      );
      await screen.findByRole('alert');
      expect(field).toHaveValue(isLanguage ? 'Old draft' : 'Cyrl');
      view.unmount();
      resetDesktopSessions();
      const reopened = openDesktopSession(folder, [folder]);
      if (isLanguage)
        expect(
          callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: language.id }),
        ).toMatchObject({ name: { zh: 'New name' } });
      else
        expect(
          callDesktopSession(reopened.sessionId, 'orthographies.list', { languageId: language.id }),
        ).toMatchObject([{ id: scheme.id, scriptTag: 'Arab' }]);
    },
  );

  it('keeps the language name when the new name is empty', async () => {
    const { folder, sessionId } = openFolder();
    const language = seedLanguage(sessionId);
    renderCatalog(sessionId, 'language', []);

    fireEvent.change(await screen.findByRole('textbox', { name: 'Language name' }), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read this folder');
    expect(screen.getByRole('button', { name: 'Example' })).toBeTruthy();

    resetDesktopSessions();
    const reopened = openDesktopSession(folder, [folder]);
    expect(
      callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: language.id }),
    ).toMatchObject({
      name: { zh: 'Example' },
    });
  });

  it('saves bridge rules from the desktop route and reads them back after reopen', async () => {
    const { folder, sessionId } = openFolder();
    const language = seedLanguage(sessionId);
    const source = createOrthography(requireDesktopSession(sessionId).db, {
      languageId: language.id,
      name: { en: 'Latin' },
      scriptTag: 'Latn',
      sourceType: 'built-in-reviewed',
    }) as { id: string };
    const target = createOrthography(requireDesktopSession(sessionId).db, {
      languageId: language.id,
      name: { en: 'Other' },
      scriptTag: 'Cyrl',
      sourceType: 'built-in-generated',
    }) as { id: string };
    const bridge = callDesktopSession(sessionId, 'bridges.create', {
      sourceOrthographyId: source.id,
      targetOrthographyId: target.id,
      engine: 'table-map',
      sourceRevision: 0,
      targetRevision: 0,
      status: 'draft',
      rules: { mappings: [{ from: 'a', to: 'b' }] },

      sampleCases: [{ input: 'a', expectedOutput: 'b' }],
    }) as { id: string };
    const methods: string[] = [];
    renderCatalog(sessionId, 'bridge', methods);

    fireEvent.change(await screen.findByRole('textbox', { name: 'Bridge rules' }), {
      target: { value: '{"mappings":[{"from":"b","to":"a"}]}' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save bridge' }));
    expect(await screen.findByDisplayValue('{"mappings":[{"from":"b","to":"a"}]}')).toBeTruthy();
    expect(methods).toContain('bridges.update');

    resetDesktopSessions();
    const reopened = openDesktopSession(folder, [folder]);
    expect(callDesktopSession(reopened.sessionId, 'bridges.list', {})).toEqual([
      expect.objectContaining({ id: bridge.id, rules: { mappings: [{ from: 'b', to: 'a' }] } }),
    ]);
    cleanup();
    resetDesktopSessions();
    const shown = openDesktopSession(folder, [folder]);
    renderCatalog(shown.sessionId, 'bridge', []);
    expect(await screen.findByDisplayValue('{"mappings":[{"from":"b","to":"a"}]}')).toBeTruthy();
  });

  it('leaves structural templates off the old workspace', async () => {
    const { sessionId } = openFolder();
    const methods: string[] = [];
    renderCatalog(sessionId, 'structure', methods);

    expect(
      await screen.findByText('Structural templates are not stored in this desktop project'),
    ).toBeTruthy();
    expect(methods).toEqual([]);
    expect(screen.queryByText('language-metadata-page')).toBeNull();
  });
});

it('lists a scheme even when the first language has none', async () => {
  const { sessionId } = openFolder();
  seedLanguage(sessionId);
  callDesktopSession(sessionId, 'catalog.ensureProjectDefinition', {
    name: { zh: 'Other' },
    sourceType: 'built-in-reviewed',
    iso6393: 'fra',
  });
  const languages = callDesktopSession(sessionId, 'catalog.listLanguages', {}) as { id: string }[];
  createOrthography(requireDesktopSession(sessionId).db, {
    languageId: languages[1]!.id,
    name: { en: 'Other' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  renderCatalog(sessionId, 'orthography', []);
  expect(await screen.findByRole('button', { name: /Latn/ })).toBeTruthy();
});
