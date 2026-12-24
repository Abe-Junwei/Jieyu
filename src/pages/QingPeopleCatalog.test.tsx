// @vitest-environment jsdom
import { useRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ParticipantRow } from '../app/desktopProjectReadPageAccess';
import { QingEmptyContext } from '../components/QingEmpty';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import {
  forgetOpenProjectSession,
  rememberOpenProjectSession,
} from '../desktop/openProjectSession';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ParticipantWorkspace } from './ParticipantWorkspace';
import { ProjectParticipants } from './ProjectParticipants';
import { SchemeCatalog } from './SchemeCatalog';
import type { DirectoryContext } from './projectDirectoryTypes';
import { DesktopCatalogPage } from './DesktopCatalogPage';
import { participantMemory } from './participantMemory';
import { useProjectRecordLeave } from './useProjectRecordLeave';

beforeAll(async () => {
  await preloadLocaleDictionary('zh-CN');
});
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});

const host: DesktopReadHost = {
  projectReadEnabled: true,
  chooseDesktopFolder: async () => ({ cancelled: true }),
  desktopMediaUrl: async () => ({ url: '' }),
  desktopCall: () => new Promise<never>(() => {}),
};

function page(child: React.ReactNode, qing = true) {
  return (
    <LocaleProvider locale="zh-CN">
      <QingEmptyContext.Provider value={qing}>
        <MemoryRouter>{child}</MemoryRouter>
      </QingEmptyContext.Provider>
    </LocaleProvider>
  );
}
function People({ rows }: { rows: ParticipantRow[] | null | undefined }) {
  const leave = useProjectRecordLeave(useRef<HTMLDivElement>(null), false);
  return (
    <ParticipantWorkspace
      directory={rows}
      memory={participantMemory()}
      sessionId="session"
      host={host}
      retry={vi.fn()}
      editing={false}
      leave={leave}
      onParticipantEdit={vi.fn()}
    />
  );
}
const artwork = (scene: string) => document.querySelectorAll(`[data-qing-empty="${scene}"]`);

it.each([0, 1])('opens creation from action %i and removes both empty layouts', (index) => {
  const view = render(page(<People rows={undefined} />));
  expect(artwork('people')).toHaveLength(0);
  view.rerender(page(<People rows={null} />));
  expect(artwork('people')).toHaveLength(0);
  view.rerender(page(<People rows={[]} />, false));
  expect(artwork('people')).toHaveLength(0);
  view.rerender(page(<People rows={[]} />));
  expect(artwork('people')).toHaveLength(2);
  const actions = screen.getAllByRole('button', { name: '新建参与者' });
  expect(actions).toHaveLength(2);
  fireEvent.click(actions[index]!);
  expect(artwork('people')).toHaveLength(0);
});

it('offers a search hint in both layouts only for a filtered directory', () => {
  render(
    page(
      <People
        rows={[{ id: '1', code: 'P01', name: null, pseudonym: null, roles: [], restricted: false }]}
      />,
    ),
  );
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'xyz' } });
  expect(artwork('search')).toHaveLength(2);
  expect(artwork('people')).toHaveLength(0);
  fireEvent.change(search, { target: { value: '' } });
  expect(artwork('search')).toHaveLength(0);
});

it('never suggests creating a participant in read-only mode', () => {
  render(page(<ProjectParticipants people={[]} retry={vi.fn()} />));
  expect(artwork('people')).toHaveLength(2);
  expect(screen.queryByText(/新建/)).toBeNull();
});

it('scopes schemes to the selected language and keeps the original create action', () => {
  const edit = vi.fn();
  const context = {
    language: { id: 'one' },
    model: {
      schemes: [{ languageId: 'two' }],
      snapshot: { objectLanguages: [], workingLanguages: [] },
      lists: { object: [], working: [] },
    },
    edit,
  } as unknown as DirectoryContext;
  render(page(<SchemeCatalog context={context} parts={['one']} selected="" select={vi.fn()} />));
  expect(artwork('orthography')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '新建正字法' }));
  expect(edit).toHaveBeenCalledWith('new');
});

it('refuses a new orthography for a language outside the project directory', () => {
  const edit = vi.fn();
  const context = {
    language: { id: 'one' },
    model: {
      schemes: [],
      snapshot: { objectLanguages: [], workingLanguages: [] },
      lists: { object: [], working: [] },
    },
    edit,
  } as unknown as DirectoryContext;
  render(
    page(
      <SchemeCatalog
        context={context}
        parts={['one']}
        inDirectory={false}
        selected=""
        select={vi.fn()}
      />,
    ),
  );
  const create = screen.getByRole('button', { name: '新建正字法' });
  expect(create).toBeDisabled();
  fireEvent.click(create);
  expect(edit).not.toHaveBeenCalled();
  expect(artwork('orthography')).toHaveLength(0);
  expect(screen.getByText(/不在项目语言目录中/)).toBeTruthy();
});

it.each(['bridge', 'orthography'] as const)(
  'waits for successful loading before showing the %s catalog empty state',
  async (section) => {
    rememberOpenProjectSession('session');
    const emptyHost = { ...host, desktopCall: vi.fn().mockResolvedValue([]) };
    render(page(<DesktopCatalogPage host={emptyHost} section={section} />));
    expect(artwork(section)).toHaveLength(0);
    await waitFor(() => expect(artwork(section)).toHaveLength(1));
  },
);

it('keeps catalog failures distinct from an empty bridge list', async () => {
  rememberOpenProjectSession('session');
  const failed = { ...host, desktopCall: vi.fn().mockRejectedValue(new Error('unavailable')) };
  render(page(<DesktopCatalogPage host={failed} section="bridge" />));
  await screen.findByRole('alert');
  expect(artwork('bridge')).toHaveLength(0);
});

it('keeps the folder link when the catalog has no session', () => {
  render(page(<DesktopCatalogPage host={host} section="bridge" />));
  expect(artwork('closed')).toHaveLength(1);
  expect(screen.getByRole('link', { name: '打开文件夹' })).toHaveAttribute(
    'href',
    '/desktop-project',
  );
  expect(artwork('bridge')).toHaveLength(0);
});
