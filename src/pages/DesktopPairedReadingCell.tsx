import { useRef, useState, type MouseEvent } from 'react';
import { IconTipButton } from '../components/ui/IconTip';
import { NoteDocumentIcon } from '../components/NoteDocumentIcon';
import { SelfCertaintyIcon } from '../components/SelfCertaintyIcon';
import type { TranscriptionMetadata } from './useDesktopTranscriptionMetadataController';
import { TimelineLaneDraftEditorCell } from '../components/transcription/TimelineLaneDraftEditorCell';
import type { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import { t, tf, type Locale } from '../i18n';
import { textKey } from './desktopTranscriptionTextKey';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';

type Cell = { layerId: string; unitId: string; text: string };
export type PairedReadingEditInput = {
  draft: ReturnType<typeof useDesktopDraftGuard>;
  read: ReturnType<typeof useDesktopProjectReadController>['readTextDraft'];
  leave: (go: () => void) => void;
  next?: ((layerId: string, unitId: string, text: string, savedText: string) => void) | undefined;
  disabled: boolean;
};

export function useDesktopPairedReadingEditing(
  input: PairedReadingEditInput,
  pauseFollow: () => void,
) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const active = useRef<string | null>(null);
  const latest = useRef(input.draft);
  latest.current = input.draft;
  const setActive = (key: string | null) => {
    active.current = key;
    setActiveKey(key);
  };
  const close = (key: string) => {
    if (active.current === key) setActive(null);
  };
  return {
    activeKey,
    draft: input.draft,
    next: input.next,
    open: (cell: Cell) => {
      if (input.disabled) return;
      const key = textKey(cell.layerId, cell.unitId);
      if (active.current === key) return;
      input.leave(() => {
        pauseFollow();
        setActive(key);
        const saved = cell.text;
        latest.current.syncSaved(key, saved);
        void input.read(cell.unitId, cell.layerId).then((row) => {
          if (row && active.current === key) latest.current.restore({ ...row, unitId: key }, saved);
        });
      });
    },
    finish: async (key: string) => {
      if (active.current !== key) return false;
      if (
        latest.current.draft?.unitId !== key ||
        !latest.current.canRetry ||
        (await latest.current.commit())
      ) {
        close(key);
        return true;
      }
      return false;
    },
    cancel: async (key: string) => {
      if (active.current !== key) return false;
      if (latest.current.draft?.unitId === key && !(await latest.current.discard())) return false;
      close(key);
      return true;
    },
    leave: (go: () => void) =>
      input.leave(() => {
        setActive(null);
        go();
      }),
  };
}

export function DesktopPairedReadingCell(props: {
  cell: Cell;
  selected: boolean;
  editing: ReturnType<typeof useDesktopPairedReadingEditing>;
  locale: Locale;
  translation?: boolean;
  continueText?: boolean;
  metadata?: ReturnType<TranscriptionMetadata['paint']> | undefined;
  disabled?: boolean;
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  onContextMenu: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const { cell, editing, locale } = props;
  const key = textKey(cell.layerId, cell.unitId);
  const editingThis = editing.activeKey === key;
  const focusButton = useRef<FocusOptions | null>(null);
  const label = t(
    locale,
    props.translation
      ? 'transcription.pairedReading.translationHeader'
      : 'transcription.pairedReading.sourceHeader',
  );
  const emptyTranslation = props.translation && !cell.text && !props.disabled;
  if (editingThis) {
    return (
      <TimelineLaneDraftEditorCell
        wrapperClassName="desktop-paired-reading__editor"
        inputClassName="desktop-paired-reading__input"
        title={label}
        value={editing.draft.draft?.unitId === key ? editing.draft.draft.text : cell.text}
        autoFocus
        multiline
        rows={2}
        dir="auto"
        onChange={(event) => editing.draft.edit(key, event.target.value, cell.text)}
        onCompositionStart={() => editing.draft.setComposing(true)}
        onCompositionEnd={() => editing.draft.setComposing(false)}
        onBlur={(event) => {
          if (event.relatedTarget?.closest('.transcription-toast')) return;
          void editing.finish(key);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            focusButton.current = { preventScroll: true, focusVisible: false };
            void editing.cancel(key);
          }
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            event.stopPropagation();
            const nextText = event.currentTarget.value;
            if (props.continueText && editing.next && nextText.trim()) {
              editing.next(cell.layerId, cell.unitId, nextText, cell.text);
              return;
            }
            focusButton.current = { preventScroll: true, focusVisible: false };
            void editing.finish(key);
          }
        }}
      />
    );
  }
  const certainty = props.metadata?.selfCertainty;
  const noteCount = props.metadata?.noteCount ?? 0;
  const certaintyLabel = t(
    locale,
    certainty === 'certain'
      ? 'transcription.unit.selfCertainty.certain'
      : certainty === 'uncertain'
        ? 'transcription.unit.selfCertainty.uncertain'
        : 'transcription.unit.selfCertainty.notUnderstood',
  );
  const noteLabel = tf(locale, 'transcription.notes.count', { count: noteCount });
  return (
    <div className="desktop-paired-reading__cell-line">
      <button
        ref={(node) => {
          if (!node || !focusButton.current) return;
          const options = focusButton.current;
          focusButton.current = null;
          node.focus(options);
        }}
        type="button"
        dir="auto"
        className="desktop-paired-reading__cell"
        data-skipped={props.disabled || undefined}
        aria-label={
          emptyTranslation
            ? t(locale, 'app.desktopTranscription.fillPairedTranslation')
            : !cell.text
              ? label
              : undefined
        }
        aria-pressed={props.selected}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(event);
        }}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true, focusVisible: false });
          props.onSelect(event);
          if (props.disabled || event.shiftKey || event.metaKey || event.ctrlKey) return;
          if (emptyTranslation || props.selected || event.detail === 0) editing.open(cell);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'F2' || props.disabled) return;
          event.preventDefault();
          editing.open(cell);
        }}
      >
        {cell.text || (props.translation ? null : '—')}
      </button>
      {(certainty || noteCount > 0) && (
        <div className="desktop-paired-reading__marks">
          {certainty && (
            <SelfCertaintyIcon
              certainty={certainty}
              ariaLabel={certaintyLabel}
              title={certaintyLabel}
            />
          )}
          {noteCount > 0 && (
            <IconTipButton
              className="desktop-tx-icon"
              label={noteLabel}
              onClick={() => editing.leave(() => props.metadata?.onNoteClick())}
            >
              <NoteDocumentIcon
                className="desktop-paired-reading__note-mark"
                ariaLabel={noteLabel}
              />
            </IconTipButton>
          )}
        </div>
      )}
    </div>
  );
}
