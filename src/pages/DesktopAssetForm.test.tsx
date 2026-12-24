// @vitest-environment jsdom
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import { featureFlags } from '../ai/config/featureFlags';

import { StrictMode } from 'react';
import { ToastProvider } from '../contexts/ToastContext';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { beforeAll, afterEach, expect, it, onTestFinished } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DesktopAssetReconnect } from './DesktopAssetReconnect';
import { DesktopAssetForm } from './DesktopAssetForm';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import {
  openDesktopSession,
  resetDesktopSessions,
  desktopSessionEpoch,
  requireDesktopSession,
} from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  prepareAssetCandidate,
  describeAssetCandidate,
} from '../db/desktop/projectAssetCandidates';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import type { AssetFormSource } from './useDesktopAssetFormController';
const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
  resetDesktopSessions();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});
async function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-assets-ui-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  const sourcePath = join(folder, 'synthetic.txt');
  writeFileSync(sourcePath, 'synthetic asset');
  const scope = { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder };
  const candidateId = await prepareAssetCandidate(scope, sourcePath, () => true);
  const candidate = describeAssetCandidate(requireDesktopSession(sessionId).db, scope, candidateId);
  let drop = false;
  let reject = false;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (session, method, args) => {
      if (reject && (method === 'assets.patch' || method === 'assets.get'))
        throw new Error('unsubmitted and recovery read failed');
      const result = await callDesktopSession(session, method, args);
      if (
        drop &&
        (method === 'assets.reconnect' ||
          method === 'assets.import' ||
          method === 'assets.patch' ||
          method === 'units.inspectEdit')
      )
        throw new Error('lost response');
      return result;
    },
  };
  return {
    host,
    sessionId,
    sourcePath,
    scope,
    candidate,
    setReject: (value: boolean) => {
      reject = value;
    },
    setDrop: (value: boolean) => {
      drop = value;
    },
    call: <T,>(method: string, args: unknown = {}) =>
      callDesktopSession(sessionId, method, args) as T,
  };
}
function show(f: Awaited<ReturnType<typeof fixture>>, source: AssetFormSource) {
  let closed = false;
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <LocaleProvider locale="en-US">
          <ToastProvider>
            {source.kind === 'reconnect' ? (
              <DesktopAssetReconnect
                host={f.host}
                sessionId={f.sessionId}
                source={source}
                onClose={() => {
                  closed = true;
                }}
              />
            ) : (
              <DesktopAssetForm
                host={f.host}
                sessionId={f.sessionId}
                source={source}
                onClose={() => {
                  closed = true;
                }}
              />
            )}
          </ToastProvider>
        </LocaleProvider>
      ),
    },
  ]);
  const app = render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return { ...app, closed: () => closed };
}
it('imports through the form, keeps null rights, edits and reads information back after reopen', async () => {
  const f = await fixture();
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.change(screen.getByRole('textbox', { name: 'File name (required)' }), {
    target: { value: 'Field notes' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Source (optional)' }), {
    target: { value: 'Synthetic visit' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  app.unmount();
  const imported = f.call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  expect(imported).toMatchObject({
    display_name: 'Field notes',
    source_text: 'Synthetic visit',
    license_text: null,
    access_text: null,
  });
  const edit = show(f, { kind: 'edit', assetId: imported.id });
  const name = await screen.findByRole('textbox', { name: 'File name (required)' });
  fireEvent.change(name, { target: { value: 'Updated field notes' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'License (optional)' }), {
    target: { value: 'Ask first' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(edit.closed()).toBe(true));
  edit.unmount();
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: imported.id }).asset).toMatchObject({
    display_name: 'Updated field notes',
    license_text: 'Ask first',
    source_text: 'Synthetic visit',
  });
});
it('holds an uncertain import open and checks the original receipt without producing a second asset', async () => {
  const f = await fixture();
  f.setDrop(true);
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(app.closed()).toBe(false);
  f.setDrop(false);
  fireEvent.click(check);
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(1);
});
it('keeps a draft after revision conflict and only replaces it on explicit load latest', async () => {
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Original' } },
    association: null,
  });
  show(f, { kind: 'edit', assetId: saved.asset.id });
  fireEvent.change(await screen.findByRole('textbox', { name: 'File name (required)' }), {
    target: { value: 'Unsaved draft' },
  });
  f.call('assets.patch', {
    assetId: saved.asset.id,
    assetExpectedRevision: saved.asset.metadata_revision,
    assetExpectedGeneration: saved.asset.lifecycle_generation,
    operationId: crypto.randomUUID(),
    patch: { displayName: 'External update' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('External update');
  expect(screen.getByRole('textbox', { name: 'File name (required)' })).toHaveValue(
    'Unsaved draft',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Load latest content' }));
  expect(screen.getByRole('textbox', { name: 'File name (required)' })).toHaveValue(
    'External update',
  );
});
it('keeps the import draft on a definite write failure and retries only after explicit action', async () => {
  const f = await fixture();
  const db = requireDesktopSession(f.sessionId).db;
  db.exec(
    "CREATE TEMP TRIGGER fail_asset_ui BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.change(screen.getByRole('textbox', { name: 'File name (required)' }), {
    target: { value: 'Retained input' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await screen.findByText('Could not save. Your input is kept. Review it and try again.');
  expect(screen.getByRole('textbox', { name: 'File name (required)' })).toHaveValue(
    'Retained input',
  );
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(0);
  db.exec('DROP TRIGGER fail_asset_ui');
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(
    f.call<AssetSnapshot['asset'][]>('assets.list').map((asset) => asset.display_name),
  ).toEqual(['Retained input']);
});
it('cancels immediately when dropping a prepared import and leaves the original file alone', async () => {
  const f = await fixture();
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('button', { name: 'Discard changes' })).toBeNull();
  expect(app.closed()).toBe(true);
  app.unmount();
  await waitFor(() =>
    expect(() => f.call('assets.candidate', { candidateId: f.candidate.candidateId })).toThrow(),
  );
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(0);
  expect(readFileSync(f.sourcePath, 'utf8')).toBe('synthetic asset');
});

it('focuses the required name and never imports an unnamed asset', async () => {
  const f = await fixture();
  show(f, { kind: 'import', candidate: f.candidate });
  const name = screen.getByRole('textbox', { name: 'File name (required)' });
  fireEvent.change(name, { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await screen.findByText('Enter a file name.');
  await waitFor(() => expect(name).toHaveFocus());
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(0);
});
it('keeps a proven unsubmitted metadata edit retryable when its conflict refresh fails', async () => {
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Original' } },
    association: null,
  });
  const app = show(f, { kind: 'edit', assetId: saved.asset.id });
  fireEvent.change(await screen.findByRole('textbox', { name: 'File name (required)' }), {
    target: { value: 'Retryable edit' },
  });
  f.setReject(true);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Could not save. Your input is kept. Review it and try again.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled());
  expect(screen.queryByRole('button', { name: 'Check save result' })).toBeNull();
  f.setReject(false);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).asset.display_name).toBe(
    'Retryable edit',
  );
});

it('reconnects identical content through the confirmation and recovers a lost reply without changing asset identity', async () => {
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Original' } },
    association: null,
  });
  const db = requireDesktopSession(f.sessionId).db;
  const file = db
    .prepare('SELECT relpath FROM attachment_files WHERE id=?')
    .get(saved.asset.file_id) as { relpath: string };
  writeFileSync(join(dirname(f.sourcePath), file.relpath), 'damaged bytes');
  const scope = {
    sessionId: f.sessionId,
    epoch: desktopSessionEpoch(),
    ownerId: 0,
    folder: dirname(f.sourcePath),
  };
  const candidateId = await prepareAssetCandidate(scope, f.sourcePath, () => true);
  const candidate = describeAssetCandidate(db, scope, candidateId);
  f.setDrop(true);
  const app = show(f, { kind: 'reconnect', assetId: saved.asset.id, candidate });
  await screen.findByText('Original');
  fireEvent.click(screen.getByRole('button', { name: 'Reconnect original file' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  f.setDrop(false);
  fireEvent.click(check);
  await waitFor(() => expect(app.closed()).toBe(true));
  app.unmount();
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id })).toEqual(saved);
  expect(readFileSync(join(dirname(f.sourcePath), file.relpath), 'utf8')).toBe('synthetic asset');
});

it.each(['lexeme'] as const)(
  'imports from the %s object with purpose and restriction atomically and reads back after reopen',
  async (kind) => {
    const f = await fixture();
    const project = f.call<{ id: string }>('project.get');
    let target: import('../app/desktopProjectReadPageAccess').AssetTarget = {
      kind: 'project',
      id: project.id,
    };
    if (kind === 'lexeme') {
      f.call('lexicon.saveEntry', { id: 'target', entry: { headword: 'Target', senses: [] } });
      target = { kind, id: 'target' };
    }
    const app = show(f, {
      kind: 'import',
      candidate: f.candidate,
      association: {
        target,
        information: { purposeNote: null, additionalRestriction: null },
      },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Purpose note (optional)' }), {
      target: { value: 'Field visit evidence' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Additional restriction (optional)' }), {
      target: { value: 'No redistribution' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
    await waitFor(() => expect(app.closed()).toBe(true));
    app.unmount();
    f.call('reopen');
    const asset = f.call<AssetSnapshot['asset'][]>('assets.list')[0]!;
    expect(f.call<AssetSnapshot>('assets.get', { assetId: asset.id }).links).toMatchObject([
      {
        [`${kind}_id`]: target.id,
        purpose_note: 'Field visit evidence',
        additional_restriction: 'No redistribution',
      },
    ]);
  },
);

it.each([false, true])(
  'stages an asset participant, preserving the draft on definition conflict and reopening on success (stale=%s)',
  async (stale) => {
    const { desktopParticipantsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
    Object.assign(featureFlags, {
      desktopParticipantsEnabled: true,
      desktopFieldworkPanelsEnabled: true,
    });
    onTestFinished(() => {
      Object.assign(featureFlags, { desktopParticipantsEnabled, desktopFieldworkPanelsEnabled });
    });
    const f = await fixture();
    const imported = show(f, { kind: 'import', candidate: f.candidate });
    fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
    await waitFor(() => expect(imported.closed()).toBe(true));
    imported.unmount();
    const assetId = f.call<AssetSnapshot['asset'][]>('assets.list')[0]!.id;
    const edit = show(f, { kind: 'edit', assetId });
    expect((await screen.findByText('Participants')).closest('details')?.open).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Add participant' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name (optional)' }), {
      target: { value: '  Private name  ' },
    });
    fireEvent.change(await screen.findByRole('textbox', { name: 'Pseudonym (optional)' }), {
      target: { value: 'River' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'New participant' }));
    expect(screen.queryByText(/Private name/)).toBeNull();
    const role = await screen.findByRole('combobox', { name: /Material role/ });
    fireEvent.change(role, { target: { value: 'speaker' } });
    fireEvent.keyDown(role, { key: 'Enter' });
    const term = screen.getByRole('combobox', { name: 'Genre' });
    fireEvent.change(term, { target: { value: 'Narrative' } });
    fireEvent.click(screen.getByRole('option', { name: 'Create “Narrative”' }));
    expect(f.call('participants.directory')).toEqual([]);
    if (stale) {
      const { createDefinition } = await import('../db/desktop/customFields');
      createDefinition(requireDesktopSession(f.sessionId).db, {
        targetType: 'speaker',
        name: { und: 'Status' },
        fieldType: 'text',
        required: true,
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await screen.findByText(/Required participant fields changed/);
      expect(edit.closed()).toBe(false);
      expect(screen.getByRole('button', { name: /Remove.*River/ })).toBeEnabled();
      expect(f.call('participants.directory')).toEqual([]);
      expect(f.call<AssetSnapshot>('assets.get', { assetId }).relations!.genres).toEqual([]);
      return;
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.closed()).toBe(true));
    edit.unmount();
    f.call('reopen');
    const result = f.call<AssetSnapshot>('assets.get', { assetId }).relations!;
    expect(result.genres).toHaveLength(1);
    expect(result.people).toEqual([{ personId: expect.any(String), roles: ['speaker'] }]);
    expect(f.call('participants.directory')).toMatchObject([
      { id: result.people[0]!.personId, name: null, pseudonym: 'River', code: expect.any(String) },
    ]);
    expect(f.call('participants.detail', { id: result.people[0]!.personId })).toMatchObject({
      data: { fields: { name: 'Private name', pseudonym: 'River' } },
    });
    expect(
      requireDesktopSession(f.sessionId).db.prepare('SELECT * FROM project_roles').all(),
    ).toEqual([]);
  },
);

it.each([false, true])(
  'places only assigned sensitivity labels with the access fields (grouped=%s)',
  async (grouped) => {
    const { desktopFieldworkPanelsEnabled } = featureFlags;
    Object.assign(featureFlags, { desktopFieldworkPanelsEnabled: grouped });
    onTestFinished(() => {
      Object.assign(featureFlags, { desktopFieldworkPanelsEnabled });
    });
    const f = await fixture();
    const saved = f.call<AssetSnapshot>('assets.import', {
      candidateId: f.candidate.candidateId,
      operationId: crypto.randomUUID(),
      choice: { kind: 'new', information: { displayName: 'Test document' } },
      association: null,
    });
    const assetId = saved.asset.id;
    const unmarked = show(f, { kind: 'edit', assetId });
    await screen.findByDisplayValue('Test document');
    expect(screen.queryByText('Sensitivity')).toBeNull();
    unmarked.unmount();

    requireDesktopSession(f.sessionId)
      .db.prepare(
        "INSERT INTO asset_sensitivity VALUES (?,'identity'), (?,'confidential-agreement')",
      )
      .run(assetId, assetId);
    show(f, { kind: 'edit', assetId });
    const identity = await screen.findByText('Identity document');
    const agreement = screen.getByText('Confidentiality agreement');
    const license = screen.getByLabelText('License (optional)');
    expect(
      agreement.compareDocumentPosition(license) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText('Consent evidence')).toBeNull();
    if (grouped) {
      const access = screen.getByText('Access and sharing').closest('details')!;
      expect(access).toContainElement(identity);
      expect(access).toContainElement(agreement);
      expect(access).toContainElement(license);
      expect(access.querySelector('summary')).toHaveTextContent('Sensitivity');
    }
  },
);

it('keeps hidden document bindings when adding a language and reopening the project', async () => {
  const { desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, { desktopFieldworkPanelsEnabled: true });
  onTestFinished(() => {
    Object.assign(featureFlags, { desktopFieldworkPanelsEnabled });
  });
  const f = await fixture(),
    folder = dirname(f.sourcePath);
  const { id } = f.call<{ id: string }>('project.get');
  const base = f.call<MetadataSnapshot>('project.metadata.get', { id });
  const project = f.call<MetadataSnapshot>('project.metadata.update', {
    id,
    operationId: crypto.randomUUID(),
    expectedRevision: base.revision,
    patch: {
      newLanguages: ['River', 'Hill'].map((draftId) => ({
        draftId,
        definition: { name: { und: draftId }, sourceType: 'user-custom' },
      })),
      objectLanguages: [{ languageId: 'River' }],
      workingLanguages: [{ languageId: 'Hill' }],
    },
  });
  const languageId = project.objectLanguages[0]!.languageId;
  const { id: orthographyId } = f.call<{ id: string }>('orthographies.create', {
    languageId,
    name: { und: 'Record Latin' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const { asset } = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Notes' } },
    association: null,
  });
  const assetId = asset.id;
  f.call('assets.patch', {
    assetId,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: crypto.randomUUID(),
    patch: { languages: [{ languageId, orthographyId }] },
  });
  const edit = show(f, { kind: 'edit', assetId });
  await screen.findByRole('button', { name: 'Remove · River' });
  expect(screen.queryByText('Record Latin')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Select project languages' }));
  expect(screen.getByRole('checkbox', { name: 'River' })).toBeChecked();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Hill' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(edit.closed()).toBe(true));
  edit.unmount();
  resetDesktopSessions();
  const session = openDesktopSession(folder, [folder]);
  const reopened = callDesktopSession(session.sessionId, 'assets.get', {
    assetId,
  }) as AssetSnapshot;
  expect(reopened.languages).toEqual(
    expect.arrayContaining([
      { languageId, orthographyId },
      { languageId: project.workingLanguages[0]!.languageId, orthographyId: null },
    ]),
  );
});

it('shows conflicts below the file name and keeps a lowercase extension after reopening', async () => {
  const old = featureFlags.desktopAssetNamingEnabled;
  Object.assign(featureFlags, { desktopAssetNamingEnabled: true });
  onTestFinished(() => {
    Object.assign(featureFlags, { desktopAssetNamingEnabled: old });
  });
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Lesson.one.TXT' } },
    association: null,
  });
  const edit = show(f, { kind: 'edit', assetId: saved.asset.id });
  const input = await screen.findByRole('textbox', { name: 'File name (required)' });
  expect((input as HTMLInputElement).value).toBe('Lesson.one');
  expect(screen.getByText('.txt')).toBeTruthy();
  const other = join(f.scope.folder, 'Other.TXT');
  writeFileSync(other, 'a different file');
  f.call('assets.import', {
    candidateId: await prepareAssetCandidate(f.scope, other, () => true),
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Other.TXT' } },
    association: null,
  });
  fireEvent.change(input, { target: { value: 'OTHER' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const error = await screen.findByText('This file name is taken. Enter a different name.');
  expect(error.id).toBe('asset-name-error');
  expect(input.getAttribute('aria-describedby')).toContain(error.id);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(edit.closed()).toBe(false);
  fireEvent.change(input, { target: { value: 'Lesson.two' } });
  expect(input.getAttribute('aria-invalid')).toBe('false');
  expect(document.getElementById('asset-name-error')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(edit.closed()).toBe(true));
  edit.unmount();
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).asset.display_name).toBe(
    'Lesson.two.txt',
  );
});
