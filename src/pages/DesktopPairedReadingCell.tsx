import { nativeTextEdit } from '../desktop/nativeTextEdit';
import { TimelineSegmentLanguageReviews } from '../components/TimelineSegmentLanguages';
import { openSegmentKeyboardContextMenu } from '../utils/segmentKeyboardContextMenu';
import {
  TimelineSegmentPeople,
  TimelineAcceptabilityMark,
} from '../components/TimelineSegmentRecordMarks';
import { TimelineBadges } from '../components/TimelineBadges';
import { readCardFormSelection } from '../utils/desktopFormTextSelection';
import {
  TimelineSegmentForms,
  TimelineSegmentFormReviews,
} from '../components/TimelineSegmentForms';
import { useRef, useState, type MouseEvent } from 'react';
import type { TranscriptionMetadata } from './useDesktopTranscriptionMetadataController';
import { TimelineLaneDraftEditorCell } from '../components/transcription/TimelineLaneDraftEditorCell';
import type { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import { t, type Locale } from '../i18n';
import { textKey } from './desktopTranscriptionTextKey';

type Cell = { layerId: string; unitId: string; text: string };
type CellMenuEvent = Pick<
  MouseEvent<HTMLButtonElement>,
  'preventDefault' | 'clientX' | 'clientY' | 'target' | 'currentTarget'
>;
export type PairedReadingEditInput = {
  draft: ReturnType<typeof useDesktopDraftGuard>;
  openBody: (layerId: string, unitId: string, displayedBody: string) => Promise<boolean>;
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
        void input.openBody(cell.layerId, cell.unitId, cell.text).then((ready) => {
          if (ready) setActive(key);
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
  untimed?: boolean;
  speaker?: string | undefined;
  metadata?: ReturnType<TranscriptionMetadata['paint']> | undefined;
  disabled?: boolean;
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  onContextMenu: (event: CellMenuEvent) => void;
}) {
  const { cell, editing, locale } = props;
  const key = textKey(cell.layerId, cell.unitId);
  const editingThis = editing.activeKey === key;
  const returnKeyboardFocus = useRef(false);
  const label = t(
    locale,
    props.translation
      ? 'transcription.pairedReading.translationHeader'
      : 'transcription.pairedReading.sourceHeader',
  );
  const emptyTranslation = props.translation && !cell.text && !props.disabled;
  const people = (
    <TimelineSegmentPeople
      locale={locale}
      speaker={props.speaker}
      people={props.metadata?.people}
      recipientLabel={props.metadata?.recipientLabel}
      onOpenRecord={props.metadata?.onOpenRecord}
    />
  );
  const acceptability = (
    <TimelineAcceptabilityMark locale={locale} mark={props.metadata?.grammarMark} />
  );
  if (editingThis) {
    return (
      <div className="desktop-paired-reading__cell-line">
        {people}
        {acceptability}
        <TimelineLaneDraftEditorCell
          wrapperClassName="desktop-paired-reading__editor"
          inputClassName="desktop-paired-reading__input"
          title={label}
          value={editing.draft.draft?.unitId === key ? editing.draft.draft.text : cell.text}
          autoFocus
          multiline
          rows={2}
          dir="auto"
          onChange={(event) =>
            editing.draft.edit(key, event.target.value, cell.text, nativeTextEdit(event))
          }
          onCompositionStart={() => editing.draft.setComposing(true)}
          onCompositionEnd={() => editing.draft.setComposing(false)}
          onBlur={(event) => {
            // A failed save can leave the editor open until a later pointer blur.
            if (event.currentTarget.ownerDocument.documentElement.dataset.appearance === 'qing') {
              returnKeyboardFocus.current = false;
            }
            if (event.relatedTarget?.closest('.transcription-toast')) return;
            void editing.finish(key);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              returnKeyboardFocus.current = true;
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
              returnKeyboardFocus.current = true;
              void editing.finish(key);
            }
          }}
        />
      </div>
    );
  }
  const certainty = props.metadata?.selfCertainty;
  const noteCount = props.metadata?.noteCount ?? 0;
  const { onOpenForm, formRanges, languageRanges, onOpenLanguages } = props.metadata ?? {};
  const canSelectText = !props.disabled && (onOpenForm || onOpenLanguages);
  const languageReview = (
    <TimelineSegmentLanguageReviews
      ranges={languageRanges}
      locale={locale}
      onOpen={onOpenLanguages}
    />
  );
  return (
    <div className="desktop-paired-reading__cell-line">
      {people}
      {props.untimed ? languageReview : null}
      <button
        ref={(node) => {
          if (!node || !returnKeyboardFocus.current) return;
          returnKeyboardFocus.current = false;
          node.focus({
            preventScroll: true,
            focusVisible: node.ownerDocument.documentElement.dataset.appearance === 'qing',
          });
        }}
        type="button"
        dir="auto"
        className="desktop-paired-reading__cell"
        data-skipped={props.disabled || undefined}
        data-form-body={canSelectText ? '' : undefined}
        aria-label={
          emptyTranslation
            ? t(locale, 'app.desktopTranscription.fillPairedTranslation')
            : !cell.text
              ? label
              : undefined
        }
        aria-pressed={props.selected}
        aria-keyshortcuts="Shift+F10"
        onContextMenu={(event) => {
          event.preventDefault();
          // The draft guard can defer the menu until React has cleared currentTarget.
          props.onContextMenu({
            preventDefault: () => event.preventDefault(),
            clientX: event.clientX,
            clientY: event.clientY,
            target: event.target,
            currentTarget: event.currentTarget,
          });
        }}
        onClick={(event) => {
          if (canSelectText && readCardFormSelection(event.target, event.currentTarget)) return;
          event.currentTarget.focus({ preventScroll: true, focusVisible: false });
          props.onSelect(event);
          if (props.disabled || event.shiftKey || event.metaKey || event.ctrlKey) return;
          if (emptyTranslation || props.selected || event.detail === 0) editing.open(cell);
        }}
        onKeyDown={(event) => {
          if (openSegmentKeyboardContextMenu(event) || event.key !== 'F2' || props.disabled) return;
          event.preventDefault();
          editing.open(cell);
        }}
      >
        <span>
          {acceptability}
          {languageRanges?.length || (onOpenForm && formRanges?.length) ? (
            <TimelineSegmentForms
              text={cell.text}
              ranges={formRanges ?? []}
              languageRanges={languageRanges}
              locale={locale}
              onOpen={onOpenForm}
              embedded
            />
          ) : (
            cell.text || (props.translation ? null : '—')
          )}
        </span>
      </button>
      {!props.untimed ? languageReview : null}
      <TimelineSegmentFormReviews ranges={formRanges} locale={locale} onOpen={onOpenForm} />
      <TimelineBadges
        locale={locale}
        {...(certainty ? { selfCertainty: certainty } : {})}
        noteCount={noteCount}
        noteClassName="desktop-paired-reading__note-mark"
        wrapperClassName="desktop-paired-reading__marks timeline-segment-inline-badges"
        onNoteClick={() => editing.leave(() => props.metadata?.onNoteClick())}
      />
    </div>
  );
}
