import { PanelButton } from '../components/ui/PanelButton';
import { useEffect, useRef, useState } from 'react';
import { handlePickerKey } from './interlocutorPickerKeys';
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
const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();

export function InterlocutorPicker({ speakers, label, locale, recipient, close, initial }: Props) {
  const [query, filter] = useState(initial?.query ?? '');
  const [busy, wait] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const composing = useRef(false);
  useEffect(() => {
    if (!initial) return;
    const frame = requestAnimationFrame(() => {
      const row = [
        ...(root.current?.querySelectorAll<HTMLElement>(
          '[data-person-id], [data-command]:not(:disabled)',
        ) ?? []),
      ].find((el) =>
        initial.command
          ? el.dataset.command === initial.command
          : !!initial.personId && el.dataset.personId === initial.personId,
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
                command: personId
                  ? undefined
                  : (change && 'audience' in change && change.audience) || 'clear',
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
        if (root.current.contains(origin) && !origin.matches(':disabled')) origin.focus();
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
    const checkbox = recipient && id !== undefined;
    const scope = 'audience' in change ? change.audience : null;
    const checked = checkbox && partial ? 'mixed' : total > 0 && count === total;
    return (
      <PanelButton
        variant="ghost"
        key={id ?? name}
        type="button"
        role={checkbox ? 'menuitemcheckbox' : 'menuitemradio'}
        aria-checked={checked}
        aria-disabled={busy || inherited || !!menu.rosterLoading}
        title={name}
        className="context-menu-item interlocutor-choice"
        data-person-id={id}
        data-command={scope ?? undefined}
        onClick={() => {
          if (scope && checked) return;
          void submit(change);
        }}
      >
        <span className="interlocutor-mark" aria-hidden="true">
          {checkbox && checked === true ? <CheckIcon /> : null}
        </span>
        <span className="interlocutor-name">{name}</span>
        {partial && (
          <span className="interlocutor-meta">
            {tf(locale, 'app.interlocutor.covered', { count, total })}
          </span>
        )}
        {code && code !== name && (
          <span className="interlocutor-meta interlocutor-code" title={code}>
            {code}
          </span>
        )}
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
  const scopes = t(locale, 'app.interlocutor.specialScope');
  return (
    <div
      ref={root}
      className="interlocutor-picker"
      role="group"
      aria-label={label}
      aria-busy={busy}
      onKeyDown={(event) => handlePickerKey(event, close)}
    >
      <div className="interlocutor-heading">
        <strong>{label}</strong>
        {busy && (
          <span role="status" className="interlocutor-meta">
            {t(locale, 'app.directory.saving')}
          </span>
        )}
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
        className="panel-input context-menu-search-input interlocutor-search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={query}
        onCompositionStart={() => (composing.current = true)}
        onCompositionEnd={() => (composing.current = false)}
        onBlur={() => (composing.current = false)}
        onKeyDown={(event) => {
          // A composition can span key events that lack the native composing flag.
          if (composing.current) event.stopPropagation();
        }}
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
          <div className="interlocutor-meta" role="status">
            {t(locale, menu.rosterLoading ? 'app.workspace.loading' : 'app.interlocutor.noResults')}
          </div>
        )}
      </div>
      {recipient && (
        <div className="interlocutor-group" role="group" aria-label={scopes}>
          <div className="interlocutor-meta">{scopes}</div>
          {(['everyone', 'unknown'] as const).map((kind) =>
            choice(
              t(
                locale,
                kind === 'everyone'
                  ? 'app.desktopTranscription.recipientEveryone'
                  : 'app.desktopTranscription.recipientUnknown',
              ),
              menu.ranges?.[kind] ?? (menu.current === kind ? total : 0),
              { recipientIds: [], audience: kind },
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
        {(!inherited || recipient) && (
          <PanelButton
            variant="ghost"
            role="menuitem"
            className="context-menu-item interlocutor-command"
            type="button"
            data-command="clear"
            aria-disabled={
              busy ||
              inherited ||
              !!menu.rosterLoading ||
              !(recipient ? menu.active : counts.size > 0)
            }
            disabled={
              inherited || menu.rosterLoading || !(recipient ? menu.active : counts.size > 0)
            }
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
