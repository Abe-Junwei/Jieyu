import { JieyuIcon } from '../components/ui/JieyuIcon';
import { FormField } from '../components/ui/FormField';
import { useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { IconTipTrigger } from '../components/ui/IconTip';
import type { ContentNote } from '../app/desktopProjectReadPageAccess';
import { t, tf, type Locale } from '../i18n';
interface Change {
  action: 'add' | 'update' | 'delete';
  noteId?: string;
  content?: Record<string, string>;
}
function NoteTime({
  note,
  locale,
  createdOnly = false,
}: {
  note: ContentNote;
  locale: Locale;
  createdOnly?: boolean;
}) {
  const created = new Date(note.createdAt),
    updated = new Date(note.updatedAt);
  const changed = !createdOnly && updated.getTime() !== created.getTime();
  const short = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const full = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  });
  const details = [
    tf(locale, 'app.desktopTranscription.noteCreatedAt', { time: full.format(created) }),
    tf(locale, 'app.desktopTranscription.noteUpdatedAt', { time: full.format(updated) }),
  ].join('\n');
  return (
    <IconTipTrigger label={details} tipClassName="desktop-tx-notes-time-tip">
      <time
        className="desktop-tx-notes__time"
        dateTime={changed ? note.updatedAt : note.createdAt}
        aria-label={details}
        tabIndex={0}
      >
        {tf(
          locale,
          changed
            ? 'app.desktopTranscription.noteUpdatedAt'
            : 'app.desktopTranscription.noteCreatedAt',
          { time: short.format(changed ? updated : created) },
        )}
      </time>
    </IconTipTrigger>
  );
}
export function DesktopTranscriptionNotesDialog(props: {
  locale: Locale;
  request: { unitIds: string[]; textLayerId?: string; index: number; scopeLabel: string };
  notes: readonly ContentNote[];
  onClose: () => void;
  onSave: (change: Change) => Promise<void>;
}) {
  const [editing, setEditing] = useState<ContentNote | null | undefined>(
    props.request.unitIds.length > 1 || props.notes.length === 0 ? null : undefined,
  );
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'save' | 'unsaved' | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  const [focusAdd, setFocusAdd] = useState(false);
  useEffect(() => {
    if (focusAdd && !busy) {
      add.current?.focus();
      setFocusAdd(false);
    }
  }, [focusAdd, busy]);
  const { locale } = props;
  const batch = props.request.unitIds.length > 1;
  const language = locale === 'zh-CN' ? 'zh' : 'en';
  const textOf = (note: ContentNote) =>
    note.content[language] ?? Object.values(note.content)[0] ?? '';
  function closeMenu(restore = true) {
    setMenu(null);
    if (restore) trigger.current?.focus();
  }
  useEffect(() => {
    if (menu === null) return;
    const popup = menuRef.current,
      anchor = trigger.current;
    const position = () => {
      if (!popup || !anchor) return;
      const rect =
        anchor.closest('.desktop-tx-notes__row')?.getBoundingClientRect() ??
        anchor.getBoundingClientRect();
      popup.style.left = `${Math.max(8, Math.min(rect.right - 184, window.innerWidth - 192))}px`;
      popup.style.top = `${Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 82))}px`;
    };
    position();
    if (popup) {
      if (typeof popup.showPopover === 'function') popup.showPopover();
      else popup.removeAttribute('popover');
      popup.querySelector<HTMLButtonElement>('button')?.focus();
    }
    const outside = (event: MouseEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        setMenu(null);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [menu]);
  function requestClose() {
    if (busy) return;
    if (menu !== null) {
      closeMenu();
      return;
    }
    if (editing !== undefined && body !== (editing === null ? '' : textOf(editing))) {
      setError('unsaved');
      return;
    }
    props.onClose();
  }
  async function save(change: Change) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await props.onSave(change);
      setBody('');
      setEditing(undefined);
      if (change.action === 'delete') setFocusAdd(true);
    } catch {
      setError('save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <ModalPanel
      isOpen
      closeDisabled={busy}
      closeLabel={t(locale, 'app.desktopTranscription.notesClose')}
      className="desktop-tx-notes"
      bodyClassName={`desktop-tx-notes__body${batch ? ' desktop-tx-notes__body--batch' : ''}`}
      titleClassName="desktop-tx-notes__title"
      headerClassName="desktop-tx-notes__header"
      footerClassName="desktop-tx-notes__footer"
      title={
        <>
          <span>
            {editing === undefined && !batch
              ? tf(locale, 'app.desktopTranscription.notesTitle', { index: props.request.index })
              : t(
                  locale,
                  batch
                    ? 'app.desktopTranscription.batchNotes'
                    : editing === null
                      ? 'app.desktopTranscription.addNote'
                      : 'app.desktopTranscription.editNote',
                )}
          </span>
          {batch ? null : (
            <span className="desktop-tx-notes__scope">{props.request.scopeLabel}</span>
          )}
        </>
      }
      onClose={requestClose}
      footer={
        editing === undefined ? undefined : (
          <>
            <PanelButton disabled={busy} onClick={props.onClose}>
              {t(locale, 'app.desktopTranscription.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={busy || body.trim() === ''}
              onClick={() =>
                void save({
                  action: editing === null ? 'add' : 'update',
                  ...(editing === null ? {} : { noteId: editing.id }),
                  content: { ...editing?.content, [language]: body },
                })
              }
            >
              {t(
                locale,
                batch
                  ? 'app.desktopTranscription.notesConfirm'
                  : 'app.desktopTranscription.saveNote',
              )}
            </PanelButton>
          </>
        )
      }
    >
      {batch ? (
        <p>
          {tf(locale, 'app.desktopTranscription.batchNotesHint', {
            count: props.request.unitIds.length,
          })}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="desktop-tx-notes__error">
          {t(
            locale,
            error === 'save'
              ? 'app.desktopTranscription.noteSaveFailed'
              : 'app.desktopTranscription.noteUnsaved',
          )}
        </p>
      ) : null}
      {editing === undefined ? (
        <>
          <div className="desktop-tx-notes__list">
            {props.notes.map((note, index) => (
              <div key={note.id} className="desktop-tx-notes__row">
                <div className="desktop-tx-notes__copy">
                  {note.category === null ? null : (
                    <small>{t(locale, `workspace.annotation.noteCategory.${note.category}`)}</small>
                  )}
                  <p>{textOf(note)}</p>
                  <NoteTime note={note} locale={locale} />
                </div>
                <IconTipTrigger
                  label={t(locale, 'app.desktopTranscription.noteActions')}
                  suspended={menu === note.id}
                >
                  <button
                    type="button"
                    className="icon-btn desktop-tx-notes__more"
                    disabled={busy}
                    autoFocus={index === 0}
                    aria-label={
                      t(locale, 'app.desktopTranscription.noteActions') +
                      (props.notes.length > 1 ? ` · ${index + 1}` : '')
                    }
                    aria-haspopup="menu"
                    aria-expanded={menu === note.id}
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setMenu(menu === note.id ? null : note.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        trigger.current = event.currentTarget;
                        setMenu(note.id);
                      }
                    }}
                  >
                    <JieyuIcon name="EllipsisVertical" />
                  </button>
                </IconTipTrigger>
                {menu === note.id ? (
                  <div
                    ref={menuRef}
                    popover="manual"
                    role="menu"
                    className="desktop-action-menu desktop-tx-notes__menu"
                    aria-label={
                      t(locale, 'app.desktopTranscription.noteActions') +
                      (props.notes.length > 1 ? ` · ${index + 1}` : '')
                    }
                    onBlur={(event) => {
                      if (
                        event.relatedTarget instanceof Node &&
                        !event.currentTarget.contains(event.relatedTarget)
                      )
                        setMenu(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        closeMenu();
                        return;
                      }
                      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                      event.preventDefault();
                      const buttons = [
                        ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
                      ];
                      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                      const next =
                        event.key === 'Home'
                          ? 0
                          : event.key === 'End'
                            ? buttons.length - 1
                            : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                              buttons.length;
                      buttons[next]?.focus();
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMenu(false);
                        setError(null);
                        setEditing(note);
                        setBody(textOf(note));
                      }}
                    >
                      {t(locale, 'app.desktopTranscription.editNote')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => {
                        closeMenu();
                        void save({ action: 'delete', noteId: note.id });
                      }}
                    >
                      {t(locale, 'app.desktopTranscription.deleteNote')}
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <PanelButton
            variant="subtle"
            icon="Plus"
            ref={add}
            disabled={busy}
            onClick={() => {
              setError(null);
              setEditing(null);
              setBody('');
            }}
          >
            {t(locale, 'app.desktopTranscription.addNote')}
          </PanelButton>
        </>
      ) : (
        <>
          <FormField label={t(locale, 'app.desktopTranscription.noteContent')}>
            <textarea
              autoFocus
              value={body}
              disabled={busy}
              onChange={(event) => setBody(event.target.value)}
            />
          </FormField>
          {editing ? <NoteTime note={editing} locale={locale} createdOnly /> : null}
        </>
      )}
      {batch ? (
        <p className="desktop-tx-notes__hint">
          {t(locale, 'app.desktopTranscription.notesAnchorHint')}
        </p>
      ) : null}
    </ModalPanel>
  );
}
