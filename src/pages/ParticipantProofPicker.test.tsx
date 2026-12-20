// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type {
  AssetCandidateView,
  ParticipantEvidence,
  ProjectAssetRow,
} from '../app/desktopProjectReadPageAccess';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ParticipantProofPicker } from './ParticipantProofPicker';

beforeAll(() => preloadLocaleDictionary('en-US'));
beforeEach(() => rememberOpenProjectSession('session'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});

function row(id: string): ProjectAssetRow {
  return {
    id,
    media_id: id,
    file_id: null,
    source_file_id: null,
    media_qualification_status: 'ready',
    display_name: id + '.wav',
    description: null,
    source_text: 'From ' + id,
    license_text: 'Permission ' + id,
    access_text: null,
    metadata_revision: 7,
    lifecycle_generation: 0,
    created_at: '',
    updated_at: '',
    deleted_at: null,
    retain_until: null,
    reminder_shown_at: null,
  };
}

const candidate: AssetCandidateView = {
  candidateId: 'candidate',
  filename: 'local.wav',
  sha256: 'digest',
  byteSize: 12800,
  mimeType: 'audio/wav',
  kind: 'audio',
  mediaQualification: { status: 'ready', durationSec: 3.5 },
  duplicates: [],
};

function open(
  choose: NonNullable<DesktopReadHost['chooseProjectAsset']>,
  linked: ParticipantEvidence[] = [],
) {
  const onApply = vi.fn();
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopCall: vi.fn(async () => ({ cancelled: true })),
    desktopMediaUrl: async () => ({ url: '' }),
    chooseProjectAsset: choose,
    cancelProjectAssetChoice: vi.fn(async () => {}),
  };
  const assets = ['one', 'two'].map((id) => ({
    id,
    label: id + '.wav',
    durationMs: 2500,
    sha256: candidate.sha256,
  }));
  const view = render(
    <LocaleProvider locale="en-US">
      <ParticipantProofPicker
        host={host}
        sessionId="session"
        assets={assets}
        linked={linked}
        current={undefined}
        previous={undefined}
        expired={false}
        onApply={onApply}
        onClose={() => view.unmount()}
      />
    </LocaleProvider>,
  );
  const project = screen.getByRole('tab', { name: 'Project assets' });
  fireEvent.keyDown(project, { key: 'ArrowRight' });
  expect(screen.getByRole('tab', { name: 'Local file' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Choose file' }));
  return { ...view, host, onApply, project };
}

const button = (name: string) => screen.getByRole('button', { name });
const confirm = () => fireEvent.click(screen.getByRole('checkbox'));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('requires a nonempty name, bounded times and a new sensitivity confirmation after reselection', async () => {
  const next = { ...candidate, candidateId: 'next', sha256: 'new' };
  const { onApply, host, unmount } = open(
    vi.fn().mockResolvedValueOnce(candidate).mockResolvedValueOnce(next),
  );
  expect(await screen.findByLabelText('Asset name (required)')).toHaveValue('local.wav');
  fill('Asset name (required)', '  ');
  confirm();
  expect(button('Apply to draft')).toBeDisabled();
  fill('Asset name (required)', 'recording');
  fill('Start time', '00:00:01.000');
  fill('End time', '00:00:03.501');
  expect(button('Apply to draft')).toBeDisabled();
  fill('End time', '00:00:03.500');
  expect(button('Apply to draft')).toBeEnabled();
  fireEvent.click(button('Choose another file'));
  expect(await screen.findByLabelText('Start time')).toHaveValue('');
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(host.desktopCall).toHaveBeenCalledWith('session', 'assets.cancelImport', {
    candidateId: 'candidate',
  });
  expect(button('Apply to draft')).toBeDisabled();
  confirm();
  fireEvent.click(button('Apply to draft'));
  expect(onApply).toHaveBeenCalledWith(
    {
      assetId: 'next',
      sha256: 'new',
      startMs: null,
      endMs: null,
      local: { kind: 'new', candidateId: 'next', displayName: 'local.wav', sourceText: null },
    },
    next,
  );
  unmount();
  expect(host.desktopCall).toHaveBeenCalledTimes(1);
});

it('requires explicit selection and reuse, honors the existing duration and submits only its revision', async () => {
  const duplicate = { ...candidate, duplicates: [row('one'), row('two')] };
  const { onApply } = open(async () => duplicate);
  const action = await screen.findByRole('button', { name: 'Reuse original' });
  expect(action).toBeDisabled();
  expect(screen.getByText(/From two/)).toBeVisible();
  expect(screen.getByText(/Permission two/)).toBeVisible();
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'two.wav' }));
  fireEvent.click(action);
  expect(screen.queryByLabelText('Asset name (required)')).toBeNull();
  fill('Start time', '00:00:01.000');
  fill('End time', '00:00:02.501');
  confirm();
  expect(button('Apply to draft')).toBeDisabled();
  fill('End time', '00:00:02.500');
  fireEvent.click(button('Apply to draft'));
  expect(onApply).toHaveBeenCalledWith(
    {
      assetId: 'two',
      sha256: 'digest',
      startMs: 1000,
      endMs: 2500,
      local: { kind: 'reuse', candidateId: 'candidate', assetExpectedRevision: 7 },
    },
    duplicate,
  );
});

it('offers one match without copying and releases an unapplied candidate on a tab change', async () => {
  const { project, host, onApply } = open(async () => ({ ...candidate, duplicates: [row('one')] }));
  expect(await screen.findByRole('button', { name: 'Reuse original' })).toBeEnabled();
  expect(screen.queryByRole('radio')).toBeNull();
  fireEvent.click(project);
  expect(host.desktopCall).toHaveBeenCalledWith('session', 'assets.cancelImport', {
    candidateId: 'candidate',
  });
  expect(onApply).not.toHaveBeenCalled();
  expect(screen.getByRole('combobox')).toHaveValue('');
});

it('rejects an existing link and duplicate content already pending import', async () => {
  for (const pending of [false, true]) {
    const { unmount } = open(
      async () => ({ ...candidate, duplicates: pending ? [] : [row('one')] }),
      [
        {
          assetId: pending ? 'other' : 'one',
          sha256: 'digest',
          startMs: null,
          endMs: null,
          ...(pending
            ? {
                local: {
                  kind: 'new',
                  candidateId: 'other',
                  displayName: 'local.wav',
                  sourceText: null,
                },
              }
            : {}),
        },
      ],
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/already linked/);
    expect(screen.queryByRole('button', { name: /Apply to draft|Reuse original/ })).toBeNull();
    unmount();
  }
});

it('retries a failed read without disclosing a path and cancels a late file choice', async () => {
  const late = Promise.withResolvers<AssetCandidateView>();
  const choose = vi
    .fn()
    .mockRejectedValueOnce(Error('/private/path'))
    .mockReturnValueOnce(late.promise);
  const { host, onApply } = open(choose);
  expect(await screen.findByRole('alert')).not.toHaveTextContent('/private');
  fireEvent.click(button('Retry'));
  expect(screen.getByRole('status')).toHaveTextContent(/Checking/);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(host.cancelProjectAssetChoice).toHaveBeenCalledWith('session', choose.mock.calls[1]![1]);
  await act(async () => late.resolve(candidate));
  expect(host.desktopCall).toHaveBeenCalledWith('session', 'assets.cancelImport', {
    candidateId: 'candidate',
  });
  expect(onApply).not.toHaveBeenCalled();
});

it('retains edited file information only for matching content and requests fresh confirmation', async () => {
  open(
    vi
      .fn()
      .mockResolvedValueOnce(candidate)
      .mockResolvedValueOnce({ ...candidate, candidateId: 'new', filename: 'renamed.wav' }),
  );
  await screen.findByLabelText('Asset name (required)');
  fill('Asset name (required)', 'Interview');
  fill('Source (optional)', 'Survey');
  fill('Start time', '00:00:00.500');
  confirm();
  fireEvent.click(button('Choose another file'));
  await screen.findByText('renamed.wav');
  expect(screen.getByLabelText('Asset name (required)')).toHaveValue('Interview');
  expect(screen.getByLabelText('Source (optional)')).toHaveValue('Survey');
  expect(screen.getByLabelText('Start time')).toHaveValue('');
  expect(screen.getByRole('checkbox')).not.toBeChecked();
});

it.each([
  { unavailableOriginal: true, duplicates: [] },
  { unavailableProofIds: ['one'], duplicates: [row('one')] },
  { duplicates: [{ ...row('one'), deleted_at: '2026-12-20' }] },
  { duplicates: [row('unknown')] },
])(
  'never treats unavailable originals as new, even with no visible matches (%#)',
  async (match) => {
    const choose = vi
      .fn()
      .mockResolvedValueOnce({ ...candidate, ...match })
      .mockResolvedValueOnce({
        ...candidate,
        candidateId: 'restored',
        duplicates: [row('one')],
      });
    const { host, onApply } = open(choose);
    expect(await screen.findByRole('alert')).toHaveTextContent(/matching original.*unavailable/);
    expect(screen.queryByRole('button', { name: /Apply to draft|Reuse original/ })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(button('Choose another file'));
    expect(await screen.findByRole('button', { name: 'Reuse original' })).toBeEnabled();
    expect(host.desktopCall).toHaveBeenCalledWith('session', 'assets.cancelImport', {
      candidateId: 'candidate',
    });
    expect(onApply).not.toHaveBeenCalled();
  },
);

it('only offers a usable original among damaged and available matches', async () => {
  const { onApply } = open(async () => ({
    ...candidate,
    duplicates: [row('one'), row('two')],
    unavailableProofIds: ['one'],
  }));
  fireEvent.click(await screen.findByRole('button', { name: 'Reuse original' }));
  expect(screen.queryByText(/one\.wav/)).toBeNull();
  expect(screen.getByText(/two\.wav/)).toBeVisible();
  confirm();
  fireEvent.click(button('Apply to draft'));
  expect(onApply.mock.calls[0]![0]).toMatchObject({ assetId: 'two', local: { kind: 'reuse' } });
});

it('keeps the current file, details, range and confirmation when the system chooser is cancelled', async () => {
  const { host, unmount } = open(
    vi.fn().mockResolvedValueOnce(candidate).mockResolvedValueOnce({ cancelled: true }),
  );
  await screen.findByLabelText('Asset name (required)');
  fill('Asset name (required)', 'Statement');
  fill('Source (optional)', 'Fieldwork');
  fill('Start time', '00:00:00.500');
  fill('End time', '00:00:01.250');
  confirm();
  fireEvent.click(button('Choose another file'));
  expect(await screen.findByLabelText('Asset name (required)')).toHaveValue('Statement');
  expect(screen.getByLabelText('Source (optional)')).toHaveValue('Fieldwork');
  expect(screen.getByLabelText('Start time')).toHaveValue('00:00:00.500');
  expect(screen.getByLabelText('End time')).toHaveValue('00:00:01.250');
  expect(screen.getByRole('checkbox')).toBeChecked();
  expect(button('Apply to draft')).toBeEnabled();
  expect(host.desktopCall).not.toHaveBeenCalled();
  unmount();
  expect(host.desktopCall).toHaveBeenCalledTimes(1);
});
