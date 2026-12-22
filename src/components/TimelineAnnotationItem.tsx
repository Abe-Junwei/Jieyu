import {
  TimelineSegmentLanguageReviews,
  type DisplayLanguageRange,
} from './TimelineSegmentLanguages';
import { openSegmentKeyboardContextMenu } from '../utils/segmentKeyboardContextMenu';
import {
  type SegmentPeople,
  peopleSummary,
  TimelineSegmentPeople,
  TimelineAcceptabilityMark,
} from './TimelineSegmentRecordMarks';
import { TimelineSegmentForms, TimelineSegmentFormReviews } from './TimelineSegmentForms';
import type { SegmentFormRange } from '../db/desktop/segmentFormRanges';
import { readCardFormSelection } from '../utils/desktopFormTextSelection';
import { TimelinePeoplePreview } from './TimelinePeoplePreview';
import { TimelineOverlapControls } from './TimelineOverlapControls';
import { JieyuIcon } from './ui/JieyuIcon';
import { featureFlags } from '../ai/config/featureFlags';
import {
  memo,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ChangeEvent,
  type CompositionEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { TimelineDraftSaveStatus } from './transcription/TimelineDraftEditorSurface';
import { TimelineLaneDraftEditorCell } from './transcription/TimelineLaneDraftEditorCell';
import { t, tf, useLocale } from '../i18n';
import type { UnitSelfCertainty } from '../utils/unitSelfCertainty';
import { segmentConfidenceClass } from '../utils/segmentConfidence';
import { TimelineBadges } from './TimelineBadges';
import { IconTipButton, IconTipTrigger } from './ui/IconTip';
import { useTimelineSpeakerVisibility } from '../hooks/transcription/useTimelineSpeakerVisibility';
import { useTimelineTextVisibility } from '../hooks/transcription/useTimelineTextVisibility';
import { useTimelineWidgetOverflow } from '../hooks/transcription/useTimelineWidgetOverflow';

// ── Types ────────────────────────────────────────────────────

export interface TimelineAnnotationItemProps {
  /** Content wrapping is independent of time coordinates. */
  textFlow?: 'wrap' | undefined;
  /** Marks the element with `data-unit-id` and makes it focusable from script (focus return). */
  unitId?: string;
  navigation?:
    | Pick<
        React.HTMLAttributes<HTMLElement>,
        'aria-description' | 'tabIndex' | 'onFocus' | 'onBlur' | 'onKeyDownCapture'
      >
    | undefined;
  left: number | string;
  width: number | string;
  densityAnchor?: boolean;
  isSelected: boolean;
  isSelectionMember?: boolean;
  isLayerCurrent?: boolean;
  isActive: boolean;
  isCompact: boolean;
  title: string;
  draft: string;
  placeholder?: string;
  editorDisabled?: boolean;
  speakerLabel?: string;
  speakerColor?: string;
  /** Visible speaker name. The badge above stays hidden. */
  speakerName?: string;
  recipientLabel?: string;
  people?: SegmentPeople;
  grammarMark?: 'suspect' | 'ungrammatical';
  onOpenRecord?: (anchor?: HTMLElement) => void;
  languageRanges?: DisplayLanguageRange[];
  onOpenLanguages?: () => void;
  formRanges?: SegmentFormRange[];
  onOpenForm?: (id: string) => void;
  retainedTime?: string | undefined;
  /** Extra box style for a speaker row: top, height, z-index. */
  frameStyle?: CSSProperties;
  onCycleOverlap?: () => void;
  onToggleOverlapWindow?: () => void;
  overlapWindowExpanded?: boolean;
  noteCount?: number;
  overlapCycleIndicator?: { index: number; total: number };
  /** Machine-transcription confidence 0–1. A number colors the text; absent stays ink. */
  confidence?: number;
  /** 标注者自我确信度角标 | Annotator self-certainty badge */
  selfCertainty?: UnitSelfCertainty;
  selfCertaintyTitle?: string;
  selfCertaintyAmbiguous?: boolean;
  skipProcessing?: boolean;
  rangeReviewRequired?: boolean;
  content?: ReactNode;
  tools?: ReactNode;
  hasTrailingTools?: boolean;
  saveStatus?: TimelineDraftSaveStatus;
  onRetrySave?: () => void;
  onAlignmentPointerDown?: ((e: PointerEvent<HTMLDivElement>) => void) | undefined;
  onClick: (e: MouseEvent) => void;
  onContextMenu: (e: MouseEvent) => void;
  onDoubleClick: () => void;
  onResizeStartPointerDown?: ((e: PointerEvent<HTMLSpanElement>) => void) | undefined;
  onResizeEndPointerDown?: ((e: PointerEvent<HTMLSpanElement>) => void) | undefined;
  /** Untimed chips keep a display width and do not expose edge handles. */
  resizable?: boolean;
  /** 平移语段时间范围（与波形上拖动区域一致）| Move segment time range, like waveform region drag */
  onBodyMovePointerDown?: (e: PointerEvent<HTMLDivElement>) => void;
  onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onCompositionStart?: (e: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onCompositionEnd?: (e: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onFocus?: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onBlur: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onNoteClick?: (e: MouseEvent) => void;
  /** 层级显示样式 | Layer display style overrides */
  layerStyle?: CSSProperties;
  /** 内容方向 | Text direction */
  contentDirection?: 'ltr' | 'rtl';
}

// ── Component ────────────────────────────────────────────────

export const TimelineAnnotationItem = memo(function TimelineAnnotationItem({
  unitId,
  navigation,
  left,
  width,
  densityAnchor,
  isSelected,
  isSelectionMember,
  isLayerCurrent,
  isActive,
  isCompact,
  title,
  draft,
  placeholder,
  editorDisabled = false,
  speakerLabel,
  speakerColor,
  speakerName,
  recipientLabel,
  people,
  grammarMark,
  onOpenRecord,
  languageRanges,
  onOpenLanguages,
  formRanges,
  onOpenForm,
  retainedTime,
  frameStyle,
  onCycleOverlap,
  onToggleOverlapWindow,
  overlapWindowExpanded,
  noteCount,
  overlapCycleIndicator,
  confidence,
  selfCertainty,
  selfCertaintyTitle,
  selfCertaintyAmbiguous,
  skipProcessing,
  rangeReviewRequired,
  content,
  tools,
  hasTrailingTools,
  saveStatus,
  onRetrySave,
  onAlignmentPointerDown,
  onClick,
  onContextMenu,
  onDoubleClick,
  onResizeStartPointerDown,
  onResizeEndPointerDown,
  resizable = true,
  onBodyMovePointerDown,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onFocus,
  onBlur,
  onKeyDown,
  onNoteClick,
  layerStyle,
  textFlow,
  contentDirection,
}: TimelineAnnotationItemProps) {
  const locale = useLocale();
  const editorRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cardRef = useTimelineWidgetOverflow(Boolean(content || tools || onCycleOverlap));

  const hasBody = !content && !skipProcessing && !isActive && Boolean(draft.trim());
  const { textRef, collapsed, overflowing } = useTimelineTextVisibility(draft, hasBody, layerStyle);

  const rendersInlineEditor = !content && !skipProcessing && isActive;
  const keptMultiline = useRef(false);
  if (!rendersInlineEditor) keptMultiline.current = false;
  const multiline =
    textFlow === 'wrap' ||
    draft.includes('\n') ||
    keptMultiline.current ||
    (featureFlags.desktopTranscriptionUntimedEnabled && resizable === false);
  if (rendersInlineEditor && multiline) keptMultiline.current = true;
  const summary = peopleSummary(locale, speakerName, recipientLabel, people);
  const preview = summary ? [summary, draft || title].filter(Boolean).join('\n') : draft;
  const hiddenRoles = useTimelineSpeakerVisibility(
    cardRef,
    summary,
    layerStyle,
    rendersInlineEditor,
    textFlow,
    recipientLabel,
  );

  useLayoutEffect(() => {
    if (!retainedTime) return;
    const field = textRef.current ?? textareaRef.current ?? editorRef.current;
    const card = field?.closest<HTMLElement>('.timeline-annotation');
    const slot = card?.querySelector<HTMLElement>('.desktop-tx-retained-time-slot');
    if (!field || !card || !slot) return;
    const align = () => {
      const rect = field.getBoundingClientRect(),
        target = slot.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(field).lineHeight);
      const previous = parseFloat(card.style.getPropertyValue('--tx-first-line-offset')) || 0;
      const offset = previous + rect.top + line / 2 - target.top - target.height / 2;
      if (Number.isFinite(offset) && Math.abs(offset - previous) > 0.01)
        card.style.setProperty('--tx-first-line-offset', `${offset}px`);
    };
    align();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
    observer?.observe(field);
    observer?.observe(card);
    return () => {
      observer?.disconnect();
      card.style.removeProperty('--tx-first-line-offset');
    };
  }, [retainedTime, rendersInlineEditor, textRef]);

  useLayoutEffect(() => {
    if (!rendersInlineEditor) return;
    const field = textareaRef.current ?? editorRef.current;
    // Restoring a conflicting draft opens a modal before its editor mounts.
    const modal = field?.ownerDocument.activeElement?.closest('[role="dialog"][aria-modal="true"]');
    if (!modal || modal.contains(field)) field?.focus({ preventScroll: true });
  }, [rendersInlineEditor]);

  const showActions = hiddenRoles && !isActive && !skipProcessing && !content && people;
  const annotation = (
    <IconTipTrigger
      preferBelow={Boolean(people)}
      tipClassName="desktop-tx-text-tip"
      label={preview}
      suspended={
        Boolean(showActions) || !hasBody || !((!people && summary) || collapsed || overflowing)
      }
    >
      <div
        ref={cardRef}
        data-density-editor={(densityAnchor && isActive) || undefined}
        data-density-anchor={(densityAnchor && !isActive) || undefined}
        data-text-flow={textFlow}
        data-layer-records={featureFlags.desktopLayerRecordsEnabled ? '' : undefined}
        data-selection-member={isSelected && isSelectionMember ? 'true' : undefined}
        data-row-note={noteCount && onNoteClick ? 'true' : undefined}
        data-row-certainty={selfCertainty || selfCertaintyAmbiguous ? 'true' : undefined}
        data-untimed={resizable === false ? 'true' : undefined}
        data-overlap-back={overlapCycleIndicator && frameStyle?.zIndex === 1 ? 'true' : undefined}
        className={[
          'timeline-annotation',
          onAlignmentPointerDown ? 'timeline-annotation-align-source' : '',
          onOpenForm || onOpenLanguages ? 'timeline-annotation-can-mark-forms' : '',
          isSelected ? 'timeline-annotation-selected' : '',
          isLayerCurrent ? 'timeline-annotation-layer-current' : '',
          isActive ? 'timeline-annotation-active' : '',
          isCompact ? 'timeline-annotation-compact' : '',
          collapsed ? 'timeline-annotation-text-collapsed' : '',
          !draft.trim() && !isActive ? 'timeline-annotation-empty' : '',
          retainedTime ? 'timeline-annotation-retained-time' : '',
          speakerLabel ? 'timeline-annotation-has-speaker' : '',
          hasTrailingTools ? 'timeline-annotation-has-tools' : '',
          segmentConfidenceClass(confidence),
          !rendersInlineEditor && (selfCertainty || selfCertaintyAmbiguous)
            ? 'timeline-annotation-has-self-certainty'
            : '',
          skipProcessing ? 'timeline-annotation-skipped' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{
          left,
          width,
          ...(speakerColor ? ({ '--speaker-color': speakerColor } as CSSProperties) : {}),
          ...layerStyle,
          ...frameStyle,
        }}
        dir={contentDirection}
        role={summary || navigation ? 'group' : undefined}
        aria-label={summary ? preview : navigation ? draft || title : undefined}
        {...(unitId === undefined
          ? {}
          : { 'data-unit-id': unitId, tabIndex: showActions ? 0 : -1 })}
        {...navigation}
        onPointerDown={onAlignmentPointerDown}
        onClick={(event) => {
          if (
            !(onOpenForm || onOpenLanguages) ||
            !readCardFormSelection(event.target, event.currentTarget)
          )
            onClick(event);
        }}
        onKeyDown={openSegmentKeyboardContextMenu}
        onContextMenu={(event) => {
          if (
            (onOpenForm || onOpenLanguages) &&
            readCardFormSelection(event.target, event.currentTarget)
          ) {
            onContextMenu(event);
            return;
          }
          if (
            event.target instanceof Element &&
            event.target.closest(
              'input, textarea, select, button, summary, audio, .timeline-translation-audio-controls, [role="button"], [contenteditable="true"]',
            )
          ) {
            event.stopPropagation();
            return;
          }
          onContextMenu(event);
        }}
        title={
          onAlignmentPointerDown
            ? t(locale, 'app.desktopTranscription.sourceAlignment.dragBody')
            : (people && summary) || collapsed || overflowing
              ? undefined
              : speakerName
                ? `${speakerName}\n${title}`
                : title
        }
        onDoubleClick={onDoubleClick}
      >
        {onBodyMovePointerDown && !isActive && !skipProcessing && !content ? (
          <div
            className="timeline-annotation-body-move"
            title={t(locale, 'transcription.timeline.annotation.bodyMove')}
            onPointerDown={onBodyMovePointerDown}
          />
        ) : null}
        {resizable && onResizeStartPointerDown ? (
          <span
            className="timeline-annotation-resize-handle timeline-annotation-resize-handle-start"
            onPointerDown={onResizeStartPointerDown}
          />
        ) : null}
        {resizable && onResizeEndPointerDown ? (
          <span
            className="timeline-annotation-resize-handle timeline-annotation-resize-handle-end"
            onPointerDown={onResizeEndPointerDown}
          />
        ) : null}
        {speakerLabel ? (
          <span
            className="timeline-annotation-speaker-badge"
            title={tf(locale, 'transcription.timeline.speakerTitle', { name: speakerLabel })}
            aria-hidden
          />
        ) : null}
        {rangeReviewRequired ? (
          <span
            className="timeline-annotation-range-review"
            data-testid="unit-range-review-badge"
            title={t(locale, 'app.desktopTranscription.sourceAlignment.rangeReviewRequired')}
          >
            {t(locale, 'app.desktopTranscription.sourceAlignment.rangeReviewRequired')}
          </span>
        ) : null}
        {overlapCycleIndicator && overlapCycleIndicator.total > 1 && isActive && !onCycleOverlap ? (
          <span
            className="timeline-annotation-overlap-cycle-badge"
            title={tf(locale, 'transcription.timeline.overlapCycleTitle', {
              index: overlapCycleIndicator.index,
              total: overlapCycleIndicator.total,
            })}
          >
            {overlapCycleIndicator.index}/{overlapCycleIndicator.total}
          </span>
        ) : null}
        {overlapCycleIndicator && onCycleOverlap && onToggleOverlapWindow ? (
          <TimelineOverlapControls
            {...overlapCycleIndicator}
            expanded={overlapWindowExpanded === true}
            onCycle={onCycleOverlap}
            onToggle={onToggleOverlapWindow}
          />
        ) : null}
        {overlapCycleIndicator &&
        overlapCycleIndicator.total > 1 &&
        onCycleOverlap &&
        !onToggleOverlapWindow ? (
          <button
            type="button"
            className="timeline-annotation-overlap-cycle-badge"
            title={tf(locale, 'transcription.timeline.overlapCycleTitle', {
              index: overlapCycleIndicator.index,
              total: overlapCycleIndicator.total,
            })}
            onClick={(event) => {
              event.stopPropagation();
              onCycleOverlap();
            }}
          >
            {overlapCycleIndicator.index}/{overlapCycleIndicator.total}
          </button>
        ) : null}
        {featureFlags.desktopLayerRecordsEnabled ? (
          <TimelineSegmentPeople
            {...{ locale, speaker: speakerName, people, recipientLabel, onOpenRecord }}
          />
        ) : speakerName ? (
          <span className="timeline-annotation-speaker-name" data-testid="speaker-name">
            <span className="timeline-annotation-speaker-name-text">{speakerName}</span>
          </span>
        ) : null}
        <TimelineSegmentLanguageReviews
          ranges={languageRanges}
          locale={locale}
          onOpen={onOpenLanguages}
        />
        {formRanges?.some((range) => range.needsReview) && (
          <div className="timeline-segment-review-slot">
            <TimelineSegmentFormReviews ranges={formRanges} locale={locale} onOpen={onOpenForm} />
          </div>
        )}
        {retainedTime ? (
          <div className="desktop-tx-retained-time-slot">
            {!rendersInlineEditor ? (
              <IconTipButton
                className="desktop-tx-retained-time-icon"
                label={`${t(locale, 'app.desktopTranscription.retainedTime')} · ${retainedTime}`}
                onClick={(event) => event.stopPropagation()}
              >
                <JieyuIcon name="ListClock" />
              </IconTipButton>
            ) : null}
          </div>
        ) : null}
        {(isActive || content || skipProcessing) && (
          <TimelineAcceptabilityMark locale={locale} mark={grammarMark} />
        )}
        {skipProcessing ? (
          <span className="timeline-annotation-skipped-label">
            {t(locale, 'transcription.action.skipProcessingMarked')}
          </span>
        ) : content ? (
          content
        ) : isActive ? (
          <TimelineLaneDraftEditorCell
            inputClassName="timeline-annotation-input"
            disabled={editorDisabled}
            inputRef={editorRef}
            textareaRef={textareaRef}
            multiline={multiline}
            rows={Math.min(8, Math.max(1, draft.split('\n').length))}
            value={draft}
            {...(placeholder !== undefined ? { placeholder } : {})}
            {...(contentDirection !== undefined ? { dir: contentDirection } : {})}
            {...(saveStatus !== undefined ? { saveStatus } : {})}
            {...(onRetrySave !== undefined ? { onRetry: onRetrySave } : {})}
            {...(tools ? { tools } : {})}
            toolsClassName="timeline-annotation-tools"
            onChange={onChange}
            {...(onCompositionStart ? { onCompositionStart } : {})}
            {...(onCompositionEnd ? { onCompositionEnd } : {})}
            {...(onFocus ? { onFocus } : {})}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        ) : (
          <span ref={textRef} className="timeline-annotation-text">
            <TimelineAcceptabilityMark locale={locale} mark={grammarMark} />
            {draft && ((formRanges?.length && onOpenForm) || languageRanges?.length) ? (
              <TimelineSegmentForms
                text={draft}
                ranges={formRanges ?? []}
                languageRanges={languageRanges}
                locale={locale}
                onOpen={onOpenForm}
              />
            ) : (
              draft || '\u00A0'
            )}
          </span>
        )}
        {hasBody ? (
          <div className="timeline-annotation-content-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        ) : null}
        {tools && !rendersInlineEditor && !content ? (
          <div className="timeline-annotation-tools">{tools}</div>
        ) : null}
        {!rendersInlineEditor ? (
          <TimelineBadges
            locale={locale}
            {...(selfCertainty ? { selfCertainty } : {})}
            {...(selfCertaintyTitle ? { selfCertaintyTitle } : {})}
            {...(selfCertaintyAmbiguous ? { selfCertaintyAmbiguous } : {})}
            {...(noteCount != null ? { noteCount } : {})}
            {...(onNoteClick
              ? {
                  onNoteClick: (event) => {
                    onNoteClick(event);
                  },
                }
              : {})}
          />
        ) : null}
      </div>
    </IconTipTrigger>
  );
  return (
    <>
      {showActions && (
        <TimelinePeoplePreview
          {...{
            locale,
            cardRef,
            speaker: speakerName,
            recipientLabel,
            onOpenRecord,
            people: showActions,
            text: draft || title,
          }}
        />
      )}
      {annotation}
    </>
  );
});
