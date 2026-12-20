// @vitest-environment jsdom
import { useRef } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ParticipantRow } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ParticipantWorkspace } from './ParticipantWorkspace';
import { participantMemory } from './participantMemory';
import { useProjectRecordLeave } from './useProjectRecordLeave';

beforeAll(async () => {
  await preloadLocaleDictionary('en-US');
  await preloadLocaleDictionary('zh-CN');
});
afterEach(cleanup);

it.each(['zh-CN', 'en-US'] as const)(
  'counts profiles once and keeps role origins and restricted identities distinct in %s',
  (locale) => {
    const role = (id: string, materialOnly = false) => ({
      id,
      label: id,
      builtin: 1 as const,
      materialOnly,
    });
    const person = (
      code: string,
      roles: ParticipantRow['roles'],
      restricted = false,
    ): ParticipantRow => ({
      id: code,
      code,
      name: null,
      pseudonym: null,
      roles,
      restricted,
    });
    const directory = [
      person('P001', [role('speaker'), role('consultant', true)]),
      person('P002', [role('speaker', true), role('consultant', true)]),
      person('P003', []),
      person('P004', [], true),
    ];
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: () => new Promise<never>(() => {}),
    };
    const memory = participantMemory();
    function Test() {
      const leave = useProjectRecordLeave(useRef<HTMLDivElement>(null), false);
      return (
        <ParticipantWorkspace
          directory={directory}
          memory={memory}
          sessionId="session"
          host={host}
          retry={vi.fn()}
          editing={false}
          leave={leave}
          onParticipantEdit={vi.fn()}
        />
      );
    }
    render(
      <LocaleProvider locale={locale}>
        <Test />
      </LocaleProvider>,
    );
    const zh = locale === 'zh-CN';
    function members(name: string) {
      const summary = screen.getByText(name, { selector: 'summary' });
      const rows = Array.from(summary.closest('details')!.querySelectorAll('.directory-choice'));
      expect(summary.querySelector('small')).toHaveTextContent(String(rows.length));
      return rows.map((row) => row.textContent?.match(/P\d+/)?.[0]);
    }
    const all = zh ? '全部人员' : 'All people';
    const only = zh ? '仅参与材料' : 'Materials only';
    const unassigned = zh ? '未分配角色' : 'Unassigned';
    expect(members(all)).toEqual(['P001', 'P002', 'P003', 'P004']);
    expect(members(zh ? '发音人' : 'Speaker')).toEqual(['P001', 'P002']);
    expect(members(only)).toEqual(['P002']);
    expect(members(unassigned)).toEqual(['P003']);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'p002' } });
    expect(members(all)).toEqual(['P002']);
    expect(members(only)).toEqual(['P002']);
    expect(screen.queryByText(unassigned)).toBeNull();
  },
);
