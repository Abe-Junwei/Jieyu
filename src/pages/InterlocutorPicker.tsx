import { PanelButton } from '../components/ui/PanelButton';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CheckIcon } from '../components/SvgIcons';
import type { AssignmentChange } from '../desktop/speakerAssignmentBasis';
import { t, tf, type Locale } from '../i18n';
import type { TranscriptionSpeakerMenu } from './desktopTranscriptionSpeakerMenuItem';
import '../styles/pages/interlocutor-picker.css';

type Props = {
  speakers: TranscriptionSpeakerMenu;
  initial?: import('./useResumeInterlocutor').PickerLocation;
  label: string;
  locale: Locale;
  recipient: boolean;
  close: () => void;
};
function keyDown(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  event.stopPropagation();
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
  const { key, currentTarget: root, target } = event;
  const search = target instanceof HTMLInputElement;
  if (key === 'Escape' || key === 'Tab') {
    event.preventDefault();
    close();
    return;
  }
  if (search && !['ArrowDown', 'ArrowUp', 'Enter'].includes(key)) return;
  if (!search && key === 'ArrowLeft') {
    const input = root.querySelector('input');
    input?.focus();
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter'].includes(key)) return;
  if (key === 'Enter' && !search) return;
  event.preventDefault();
  const list = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const first = list.find((btn) => btn.hasAttribute('data-person-id'));
  if (search) {
    if (key === 'Enter') first?.click();
    else if (first)
      (key === 'ArrowUp'
        ? list.filter((btn) => btn.hasAttribute('data-person-id')).at(-1)
        : first
      )?.focus();
    return;
  }
  if (!list.length) return;
  const index = list.indexOf(target as HTMLButtonElement);
  list[
    key === 'Home'
      ? 0
      : key === 'End'
        ? list.length - 1
        : (index + (key === 'ArrowUp' ? -1 : 1) + list.length) % list.length
  ]?.focus();
}
const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();

export function InterlocutorPicker({ speakers, label, locale, recipient, close, initial }: Props) {
  const [query, filter] = useState(initial?.query ?? '');
  const [busy, wait] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  useEffect(() => {
    if (!initial) return;
    const frame = requestAnimationFrame(() => {
      const row = [...(root.current?.querySelectorAll<HTMLElement>('[data-person-id]') ?? [])].find(
        (el) => el.dataset.personId === initial.personId,
      );
      (row ?? root.current?.querySelector('input'))?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [initial]);
  const menu = speakers.recipients!;
  const inherited = !!menu.inherited;
  const { total } = menu;
  const counts = recipient ? menu.counts : new Map<string, number>();
  if (!recipient)
    for (const id of speakers.values ?? [speakers.currentId])
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  const search = normalize(query);
  const matches = ({ name, code, searchName }: TranscriptionSpeakerMenu['recent'][number]) =>
    [name, code ?? '', searchName ?? ''].some((v) => normalize(v).includes(search));
  const recent = speakers.recent.filter(matches);
  const rest = speakers.rest.filter(matches);
  const hidden = [...speakers.recent, ...speakers.rest].filter(
    (row) => counts.has(row.id) && !matches(row),
  ).length;
  async function submit(change: AssignmentChange | null) {
    if (lock.current || menu.rosterLoading || inherited || !menu.apply) return;
    lock.current = true;
    wait(true);
    const origin = document.activeElement;
    try {
      const anchor = root.current?.getBoundingClientRect();
      const personId =
        change && ('speakerId' in change ? change.speakerId : change.recipientIds[0]);
      const saved = await menu.apply(
        change,
        menu.resume && anchor
          ? () =>
              menu.resume?.({
                recipient,
                personId: personId ?? undefined,
                query,
                label,
                x: anchor.left,
                y: anchor.top,
              })
          : undefined,
        close,
      );
      await new Promise<void>((done) => requestAnimationFrame(() => done()));
      if (!root.current) return;
      if ((saved && !recipient) || document.querySelector('[role="dialog"][aria-modal="true"]'))
        close();
      else if (origin instanceof HTMLElement) {
        if (root.current.contains(origin)) origin.focus();
        else {
          const personId = origin.dataset.personId;
          const entry =
            personId &&
            [...root.current.querySelectorAll<HTMLElement>('[data-person-id]')].find(
              (row) => row.dataset.personId === personId,
            );
          (entry || root.current.querySelector('input'))?.focus();
        }
      }
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function choice(
    name: string,
    count: number,
    change: AssignmentChange,
    id?: string,
    code?: string,
  ) {
    const partial = count > 0 && count < total;
    const checked = recipient && partial ? 'mixed' : count === total;
    return (
      <PanelButton
        variant="ghost"
        key={id ?? name}
        type="button"
        role={recipient ? 'menuitemcheckbox' : 'menuitemradio'}
        aria-checked={checked}
        aria-disabled={busy || inherited || !!menu.rosterLoading}
        title={name}
        className="context-menu-item interlocutor-choice"
        data-person-id={id}
        onClick={() => void submit(change)}
      >
        <span className="interlocutor-mark" aria-hidden="true">
          {recipient && checked === true ? <CheckIcon /> : null}
        </span>
        <span className="interlocutor-name">{name}</span>
        {partial && (
          <span className="interlocutor-meta">
            {tf(locale, 'app.interlocutor.covered', { count, total })}
          </span>
        )}
        {code && code !== name && <span className="interlocutor-meta">{code}</span>}
      </PanelButton>
    );
  }
  function group(title: string, rows: TranscriptionSpeakerMenu['recent']) {
    return (
      rows.length > 0 && (
        <div role="group" aria-label={title} className="interlocutor-group">
          <div className="interlocutor-meta">{title}</div>
          {rows.map(({ name, id, code }) => {
            const count = counts.get(id) ?? 0;
            return choice(
              name,
              count,
              recipient
                ? {
                    recipientIds: [id],
                    audience: null,
                    recipientAction: count === total ? 'remove' : 'add',
                  }
                : { speakerId: id },
              id,
              code,
            );
          })}
        </div>
      )
    );
  }
  const placeholder = t(locale, 'app.interlocutor.search');
  return (
    <div
      ref={root}
      className="interlocutor-picker"
      aria-busy={busy}
      onKeyDown={(event) => keyDown(event, close)}
    >
      <div className="interlocutor-heading">
        <strong>{label}</strong>
        {busy && <span role="status">{t(locale, 'app.directory.saving')}</span>}
      </div>
      {total > 1 && (
        <div className="interlocutor-meta">
          {tf(locale, 'app.interlocutor.batch', { count: total })}
        </div>
      )}
      {inherited && (
        <div className="interlocutor-meta">{t(locale, 'app.interlocutor.inherited')}</div>
      )}
      <input
        data-menu-entry
        type="search"
        className="panel-input context-menu-search-input"
        placeholder={placeholder}
        aria-label={placeholder}
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      <div className="interlocutor-list">
        {hidden > 0 && (
          <div className="interlocutor-meta" role="status">
            {tf(locale, 'app.interlocutor.hidden', { count: hidden })}
          </div>
        )}
        {group(t(locale, 'app.interlocutor.here'), recent)}
        {group(t(locale, 'app.interlocutor.others'), rest)}
        {recent.length + rest.length === 0 && (
          <div className="interlocutor-meta">
            {t(locale, menu.rosterLoading ? 'app.workspace.loading' : 'app.interlocutor.noResults')}
          </div>
        )}
      </div>
      {recipient && (
        <div className="interlocutor-group">
          {(['everyone', 'unknown'] as const).map((kind) =>
            choice(
              t(
                locale,
                kind === 'everyone'
                  ? 'app.desktopTranscription.recipientEveryone'
                  : 'app.desktopTranscription.recipientUnknown',
              ),
              menu.ranges?.[kind] ?? (menu.current === kind ? total : 0),
              { recipientIds: [], audience: menu.current === kind ? null : kind },
            ),
          )}
        </div>
      )}
      <div className="interlocutor-group">
        <PanelButton
          variant="ghost"
          role="menuitem"
          className="context-menu-item interlocutor-command"
          type="button"
          disabled={busy}
          onClick={() => {
            close();
            window.dispatchEvent(new Event('jieyu:manage-participants'));
          }}
        >
          {t(locale, 'app.interlocutor.manage')}
        </PanelButton>
        {!inherited && (
          <PanelButton
            variant="ghost"
            role="menuitem"
            className="context-menu-item interlocutor-command"
            type="button"
            disabled={busy || menu.rosterLoading || !(recipient ? menu.active : counts.size > 0)}
            onClick={() => void submit(recipient ? { recipientIds: [], audience: null } : null)}
          >
            {t(
              locale,
              recipient ? 'app.interlocutor.clearRecipients' : 'app.interlocutor.clearSpeaker',
            )}
          </PanelButton>
        )}
      </div>
    </div>
  );
}
