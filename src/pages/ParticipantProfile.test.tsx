// @vitest-environment jsdom
import { useRef, useState } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { ParticipantDetail, ParticipantSave } from '../app/desktopProjectReadPageAccess';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ParticipantProfile } from './ParticipantProfile';
import { useProjectRecordLeave } from './useProjectRecordLeave';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});
function setup(
  desktopCall: DesktopReadHost['desktopCall'],
  overrides: Partial<ParticipantDetail> = {},
) {
  const detail: ParticipantDetail = {
    id: 'a',
    basis: 'v1',
    roles: [{ id: 'speaker', label: 'speaker', builtin: 1 }],
    assets: [],
    materials: [],
    languages: [],
    definitions: [],
    durationMs: 0,
    restricted: false,
    referenced: false,
    data: {
      fields: { code: 'P001', name: 'Ann' },
      projectRoles: [],
      newRoles: [],
      languages: [],
      evidence: [],
      fieldValues: {},
    },
  };
  Object.assign(detail, overrides);
  rememberOpenProjectSession('session');
  let next = 0;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall,
    chooseProjectAsset: async () => ({
      candidateId: 'c' + ++next,
      sha256: 'hash' + next,
      filename: 'doc' + next + '.png',
      byteSize: 100,
      kind: 'image',
      mimeType: 'image/png',
      duplicates: [],
      mediaQualification: null,
    }),
  };
  const finish = vi.fn(),
    navigate = vi.fn();
  function Editor() {
    const [editing, onParticipantEdit] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const leave = useProjectRecordLeave(root, editing);
    return (
      <div ref={root}>
        <button onClick={() => leave.guard(navigate)}>Exit</button>
        {leave.dialog}
        <div className="directory-content" data-unconfirmed="false">
          <ParticipantProfile
            host={host}
            sessionId="session"
            leave={leave}
            detail={detail}
            initialRole=""
            back={null}
            onCreate={vi.fn()}
            finish={finish}
            reset={() => {}}
            onParticipantEdit={onParticipantEdit}
          />
        </div>
      </div>
    );
  }
  render(
    <LocaleProvider locale="en-US">
      <Editor />
    </LocaleProvider>,
  );
  return { finish, navigate };
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
function manageRoles() {
  click('More actions');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Manage roles' }));
}
it('keeps unassigned profiles visible and stages role changes only on explicit application', async () => {
  const saves: ParticipantSave[] = [];
  const { finish } = setup(async (_session, method, args) => {
    if (method !== 'participants.save') throw Error('unexpected request');
    saves.push(args as ParticipantSave);
    return { id: 'a' };
  });
  click('More actions');
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Manage roles',
    'View materials',
    'Delete profile',
  ]);
  expect(screen.queryByText('Removed from project')).toBeNull();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  for (const toggle of [false, true]) {
    manageRoles();
    if (toggle) {
      const box = screen.getByRole('checkbox', { name: 'Speaker' });
      fireEvent.click(box);
      fireEvent.click(box);
    }
    click('Apply to draft');
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  }
  manageRoles();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Speaker' }));
  click('Apply to draft');
  expect(screen.getByText('Unassigned')).toBeVisible();
  click('More actions');
  const deletion = screen.getByRole('menuitem', { name: 'Delete profile' });
  expect(deletion).toHaveAttribute('aria-disabled', 'true');
  expect(deletion).toHaveAttribute('aria-description', 'Save or cancel profile changes first.');
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(saves).toEqual([]);
  click('Save changes');
  await waitFor(() => expect(finish).toHaveBeenCalledWith('a'));
  expect(saves).toMatchObject([{ id: 'a', action: 'save', data: { projectRoles: ['speaker'] } }]);
});
it('checks a lost save before resuming navigation without a second write', async () => {
  const writes: ParticipantSave[] = [];
  let reachable = false;
  const { finish, navigate } = setup(async (_session, method, args) => {
    if (method === 'participants.save') writes.push(args as ParticipantSave);
    if (!reachable) throw Error('offline');
    expect(method).toBe('units.inspectEdit');
    expect(args).toMatchObject({
      operationId: writes[0]!.operationId,
      kind: 'participantSave',
      payload: writes[0],
    });
    return { status: 'committed', result: { id: 'a' } };
  });
  fireEvent.change(screen.getByLabelText('Pseudonym'), { target: { value: 'Local' } });
  click('Exit');
  click('Save and continue');
  await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  click('Exit');
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Pseudonym')).toHaveValue('Local');
  reachable = true;
  click('Check save result');
  await waitFor(() => expect(navigate).toHaveBeenCalledOnce());
  expect(finish).toHaveBeenCalledWith('a');
  expect(writes).toHaveLength(1);
});

it('distinguishes material-only roles from participation without a role and protects referenced profiles', () => {
  const call = vi.fn();
  setup(call, {
    referenced: true,
    materials: [
      {
        id: 'm',
        kind: 'manuscript',
        label: 'Story',
        roles: [{ id: 'speaker', label: 'speaker', builtin: 1 }],
        spoken: 0,
        addressed: 0,
        durationMs: 0,
      },
    ],
  });
  expect(screen.getByText('Materials only')).toBeVisible();
  manageRoles();
  expect(screen.getByRole('checkbox', { name: 'Speaker' })).not.toBeChecked();
  click('Cancel');
  click('More actions');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete profile' }));
  expect(screen.getByText(/still referenced/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Delete profile' })).toBeNull();
  click('Close');
  expect(call).not.toHaveBeenCalled();
});

const expandProof = () => fireEvent.click(screen.getByText('Consent and permissions'));
async function attach() {
  click('Link evidence');
  click('Add local file');
  click('Choose file');
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByLabelText('Asset name (required)');
  fireEvent.change(dialog.getByLabelText('Source (optional)'), {
    target: { value: 'Field visit' },
  });
  fireEvent.click(dialog.getByRole('checkbox'));
  click('Apply to draft');
}

it('keeps applied and pending files separate and releases each one on its own cancel path', async () => {
  const call = vi.fn(async () => ({ cancelled: true }));
  setup(call);
  expandProof();
  await attach();
  click('View · doc1.png');
  expect(screen.getByText(/Field visit/)).toBeVisible();
  expect(call).not.toHaveBeenCalled();
  click('Edit link');
  click('Choose another file');
  await screen.findByDisplayValue('doc2.png');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(call).toHaveBeenCalledWith('session', 'assets.cancelImport', { candidateId: 'c2' });
  expect(call).toHaveBeenCalledTimes(1);
  click('Unlink · doc1.png');
  expect(call).toHaveBeenCalledWith('session', 'assets.cancelImport', { candidateId: 'c1' });
  await attach();
  await attach();
  click('Cancel');
  expect(call).toHaveBeenCalledWith('session', 'assets.cancelImport', { candidateId: 'c3' });
  expect(call).toHaveBeenCalledWith('session', 'assets.cancelImport', { candidateId: 'c4' });
  expect(call).toHaveBeenCalledTimes(4);
  expect(screen.queryByText('Pending import')).toBeNull();
});

it('blocks a stale candidate and replaces only that file without losing other edits', async () => {
  let stale = true;
  const calls: unknown[] = [];
  const { finish } = setup(async (_session, method, payload) => {
    if (method === 'units.inspectEdit') return { status: 'not-submitted' };
    if (method === 'assets.cancelImport') {
      calls.push(payload);
      return { cancelled: true };
    }
    if (stale) throw Error('participant candidate stale c2');
    calls.push(payload);
    return { id: 'a' };
  });
  expandProof();
  await attach();
  await attach();
  click('Save changes');
  const replace = await screen.findByRole('button', { name: 'Choose another file · doc2.png' });
  fireEvent.change(screen.getByLabelText('Pseudonym'), { target: { value: 'Alias' } });
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  fireEvent.click(replace);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('alert')).toHaveTextContent('The file changed');
  click('Choose another file');
  expect(await dialog.findByRole('checkbox')).not.toBeChecked();
  fireEvent.click(dialog.getByRole('checkbox'));
  click('Apply to draft');
  expect(calls).toEqual([{ candidateId: 'c2' }]);
  stale = false;
  click('Save changes');
  await waitFor(() => expect(finish).toHaveBeenCalledOnce());
  expect(calls[1]).toMatchObject({
    data: {
      fields: { pseudonym: 'Alias' },
      evidence: [
        { assetId: 'c1', local: { candidateId: 'c1', sourceText: 'Field visit' } },
        { assetId: 'c3', local: { candidateId: 'c3', sourceText: null } },
      ],
    },
  });
});
it('keeps the file through failure and an unknown outcome, then inspects the original request', async () => {
  let state = 'fail';
  const writes: unknown[] = [];
  const { finish } = setup(async (_session, method, payload) => {
    if (method === 'participants.save') {
      writes.push(payload);
      throw Error('save failed');
    }
    if (method !== 'units.inspectEdit') throw Error(method);
    if (state === 'fail') return { status: 'not-submitted' };
    if (state === 'unknown') throw Error('offline');
    expect(payload).toMatchObject({ payload: writes.at(-1) });
    return { status: 'committed', result: { id: 'a' } };
  });
  expandProof();
  await attach();
  click('Save changes');
  expect(await screen.findByRole('alert')).toHaveTextContent(/draft is intact/);
  state = 'unknown';
  click('Retry');
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(screen.getByText('Pending import')).toBeInTheDocument();
  state = 'found';
  const before = writes.length;
  fireEvent.click(check);
  await waitFor(() => expect(finish).toHaveBeenCalledWith('a'));
  expect(writes).toHaveLength(before);
});
