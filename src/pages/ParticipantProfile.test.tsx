// @vitest-environment jsdom
import { useRef, useState } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ParticipantDetail, ParticipantSave } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ParticipantProfile } from './ParticipantProfile';
import { useProjectRecordLeave } from './useProjectRecordLeave';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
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
            host={{ desktopCall } as DesktopReadHost}
            sessionId="session"
            leave={leave}
            detail={detail}
            initialRole=""
            back={null}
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
it('keeps unassigned profiles visible and stages role changes only on explicit application', async () => {
  const saves: ParticipantSave[] = [];
  const { finish } = setup(async (_session, method, args) => {
    if (method !== 'participants.save') throw Error('unexpected request');
    saves.push(args as ParticipantSave);
    return { id: 'a' };
  });
  click('More actions');
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'View materials',
    'Delete profile',
  ]);
  expect(screen.queryByText('Removed from project')).toBeNull();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  for (const toggle of [false, true]) {
    click('Manage roles');
    if (toggle) {
      const box = screen.getByRole('checkbox', { name: 'Speaker' });
      fireEvent.click(box);
      fireEvent.click(box);
    }
    click('Apply to draft');
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  }
  click('Manage roles');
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
  click('Manage roles');
  expect(screen.getByRole('checkbox', { name: 'Speaker' })).not.toBeChecked();
  click('Cancel');
  click('More actions');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete profile' }));
  expect(screen.getByText(/still referenced/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Delete profile' })).toBeNull();
  click('Close');
  expect(call).not.toHaveBeenCalled();
});
