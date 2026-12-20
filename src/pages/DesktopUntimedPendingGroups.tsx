import { PanelButton } from '../components/ui/PanelButton';
import { nativeTextEdit } from '../desktop/nativeTextEdit';
import { TimelineSegmentLanguageReviews } from '../components/TimelineSegmentLanguages';
import { featureFlags } from '../ai/config/featureFlags';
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
import type { TranscriptionMetadata } from './desktopTranscriptionMetadataTypes';
import { DesktopAddParagraphButton } from './DesktopTranscriptionSegmentAdd';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { t, type Locale } from '../i18n';
import { alignmentEditorSlotId } from './desktopAlignmentDrag';
import { textKey } from './desktopTranscriptionTextKey';
import type { UntimedGroup } from './desktopUntimedGroups';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { LayerCardRef, LayerRowLayer } from './DesktopTranscriptionLayerRows';

/** One structural queue per time owner; associated content stays with its host unit. */
export function DesktopUntimedPendingGroups(props: {
  navigation?: import('./useDesktopTimelineNavigation').TimelineNavigation | undefined;
  locale: Locale;
  metadata?: TranscriptionMetadata | undefined;
  speakerName?: ((id: string | null) => string) | undefined;
  disabled?: boolean;
  layerId: string;
  groups: readonly UntimedGroup[];
  allUnits?: readonly DesktopPlaybackUnit[];
  layers?: readonly LayerRowLayer[];
  selectedIds: readonly string[];
  editing?: LayerCardRef | null;
  draft: { unitId: string; text: string } | null;
  onPick: (
    unit: DesktopPlaybackUnit,
    event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean },
  ) => void;
  onStartEdit?: (card: LayerCardRef, saved: string) => void;
  onStopEdit?: () => void;
  onEdit: (
    key: string,
    text: string,
    saved: string,
    native?: import('../desktop/nativeTextEdit').NativeTextEdit,
  ) => void;
  onCommit: () => void;
  onCompose: (value: boolean) => void;
  onNext?: ((layerId: string, id: string, text: string, saved: string) => void) | undefined;
  onAdd?: ((layerId: string, unitId: string) => void) | undefined;
  onAssign?: ((id: string) => void) | undefined;
  onMenu: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  onRelatedMenu?: (card: LayerCardRef, name: string, event: React.MouseEvent<HTMLElement>) => void;
  audioTools?: (layerId: string, id: string) => ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const units = props.groups.flatMap((group) => group.units);
  const all = props.allUnits ?? units;
  const primary = props.selectedIds[0];
  useEffect(() => {
    if (primary)
      root.current
        ?.querySelector(`[data-unit-id="${CSS.escape(primary)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [primary]);
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>, card: LayerCardRef, saved: string) {
    if (event.nativeEvent.isComposing) return;
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      card.layerId === props.layerId &&
      props.onNext
    ) {
      event.preventDefault();
      props.onNext(card.layerId, card.unitId, event.currentTarget.value, saved);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onEdit(textKey(card.layerId, card.unitId), saved, saved);
      props.onStopEdit?.();
    }
  }
  function renderLanguageReview(form: ReturnType<TranscriptionMetadata['paint']> | undefined) {
    return (
      <TimelineSegmentLanguageReviews
        ranges={form?.languageRanges}
        locale={props.locale}
        onOpen={form?.onOpenLanguages}
      />
    );
  }
  function renderBadges(form: ReturnType<TranscriptionMetadata['paint']> | undefined) {
    return (
      form && (
        <>
          <TimelineSegmentFormReviews
            ranges={form?.formRanges ?? []}
            locale={props.locale}
            onOpen={form?.onOpenForm}
          />
          <TimelineBadges
            locale={props.locale}
            {...(form.selfCertainty ? { selfCertainty: form.selfCertainty } : {})}
            noteCount={form.noteCount}
            onNoteClick={form.onNoteClick}
            noteClassName="timeline-segment-inline-note"
            wrapperClassName="timeline-segment-inline-badges"
          />
        </>
      )
    );
  }
  function renderBody(
    form: ReturnType<TranscriptionMetadata['paint']> | undefined,
    text: string,
    fallback: ReactNode,
  ) {
    return (
      <>
        <TimelineAcceptabilityMark locale={props.locale} mark={form?.grammarMark} />
        {form?.languageRanges?.length || (form?.onOpenForm && form.formRanges?.length) ? (
          <TimelineSegmentForms
            text={text}
            ranges={form?.formRanges ?? []}
            languageRanges={form?.languageRanges}
            locale={props.locale}
            onOpen={form?.onOpenForm}
            embedded
          />
        ) : (
          text || fallback
        )}
      </>
    );
  }
  function content(
    card: LayerCardRef,
    saved: string,
    form: ReturnType<TranscriptionMetadata['paint']> | undefined,
    label?: string,
  ) {
    const key = textKey(card.layerId, card.unitId);
    const canMarkForms = form?.onOpenForm || form?.onOpenLanguages;
    const editing = props.editing?.layerId === card.layerId && props.editing.unitId === card.unitId;
    return editing ? (
      <textarea
        className="desktop-tx-alignment-editor"
        onKeyDownCapture={props.navigation?.(card.layerId, card.unitId)?.onKeyDownCapture}
        data-layer-id={card.layerId}
        aria-label={label ?? t(props.locale, 'app.desktopTranscription.alignmentBody')}
        disabled={props.disabled === true}
        autoFocus
        rows={1}
        value={props.draft?.unitId === key ? props.draft.text : saved}
        onChange={(event) => props.onEdit(key, event.target.value, saved, nativeTextEdit(event))}
        onBlur={props.onCommit}
        onCompositionStart={() => props.onCompose(true)}
        onCompositionEnd={() => props.onCompose(false)}
        onKeyDown={(event) => keyDown(event, card, saved)}
      />
    ) : (
      <button
        type="button"
        className="desktop-tx-alignment-content"
        data-form-body={canMarkForms ? '' : undefined}
        disabled={props.disabled === true}
        onClick={(event) => {
          if (!canMarkForms || !readCardFormSelection(event.target, event.currentTarget))
            props.onStartEdit?.(card, saved);
        }}
      >
        {renderBody(form, saved, t(props.locale, 'app.desktopTranscription.alignmentEmptyText'))}
      </button>
    );
  }
  function details(unit: DesktopPlaybackUnit) {
    return (
      <div className="desktop-tx-alignment-details">
        {(props.layers ?? [])
          .filter(
            (layer) =>
              layer.tierType === 'symbolic-association' &&
              layer.units.some((item) => item.id === unit.id),
          )
          .map((layer) => {
            const related = layer.units.find((item) => item.id === unit.id)!;
            const name = layer.name[props.locale] ?? Object.values(layer.name)[0] ?? layer.id;
            const relatedCard = { layerId: layer.id, unitId: unit.id };
            const form = props.metadata?.paint(unit.id, layer.id);
            return (
              <div
                className="desktop-tx-alignment-detail"
                data-related-layer={layer.id}
                key={layer.id}
                onContextMenu={(event) => {
                  event.stopPropagation();
                  props.onRelatedMenu?.(relatedCard, name, event);
                }}
              >
                <span>{name}</span>
                {layer.modality === 'audio' ? (
                  props.audioTools?.(layer.id, unit.id)
                ) : (
                  <div className="desktop-tx-alignment-body">
                    {renderLanguageReview(form)}
                    {content(relatedCard, related.text, form, name)}
                  </div>
                )}
                {renderBadges(form)}
              </div>
            );
          })}
      </div>
    );
  }
  return (
    <section
      ref={root}
      data-allow-native-scroll="true"
      className="desktop-tx-pending-group desktop-tx-alignment-list"
      data-layer-id={props.layerId}
    >
      <ol className="desktop-tx-alignment-list__rows">
        {units.map((unit) => {
          const selected = props.selectedIds.includes(unit.id);
          const card = { layerId: props.layerId, unitId: unit.id };
          const form = props.metadata?.paint(unit.id, props.layerId);
          const editing =
            props.editing?.layerId === props.layerId && props.editing.unitId === unit.id;
          return (
            <li
              key={unit.id}
              data-unit-id={unit.id}
              data-selected={selected}
              tabIndex={-1}
              onContextMenu={(event) => props.onMenu(unit.id, event)}
            >
              <div className="desktop-tx-alignment-row">
                <span className="desktop-tx-alignment-index">
                  {String(all.findIndex((item) => item.id === unit.id) + 1).padStart(2, '0')}
                </span>
                {featureFlags.desktopLayerRecordsEnabled && (
                  <TimelineSegmentPeople
                    locale={props.locale}
                    speaker={props.speakerName?.(unit.speakerId ?? null)}
                    people={form?.people}
                    recipientLabel={form?.recipientLabel}
                    onOpenRecord={form?.onOpenRecord}
                  />
                )}
                <div className="desktop-tx-alignment-body">
                  {renderLanguageReview(form)}
                  {editing ? (
                    content(card, unit.text, form)
                  ) : (
                    <button
                      type="button"
                      className="desktop-tx-alignment-content"
                      data-form-body={form?.onOpenForm || form?.onOpenLanguages ? '' : undefined}
                      {...props.navigation?.(props.layerId, unit.id)}
                      aria-pressed={selected}
                      title={unit.text}
                      onClick={(event) => {
                        if (
                          form?.onOpenForm &&
                          readCardFormSelection(event.target, event.currentTarget)
                        )
                          return;
                        if (
                          selected &&
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.shiftKey &&
                          props.selectedIds.length === 1
                        )
                          props.onStartEdit?.(card, unit.text);
                        else props.onPick(unit, event);
                      }}
                    >
                      {renderBody(
                        form,
                        unit.text,
                        t(props.locale, 'app.desktopTranscription.untimedLabel'),
                      )}
                    </button>
                  )}
                </div>
                {renderBadges(form)}
                {props.onAdd && selected && props.selectedIds.length === 1 && (
                  <DesktopAddParagraphButton
                    disabled={props.disabled === true}
                    onAdd={() => props.onAdd?.(card.layerId, card.unitId)}
                  />
                )}
                {selected && props.selectedIds.length === 1 && props.onAssign ? (
                  <PanelButton
                    variant="primary"
                    className="desktop-tx-assign-time"
                    disabled={props.disabled === true}
                    onClick={() => props.onAssign?.(unit.id)}
                  >
                    {t(props.locale, 'app.desktopTranscription.assignTime')}
                  </PanelButton>
                ) : (
                  <span className="desktop-tx-alignment-state">
                    {t(props.locale, 'app.desktopTranscription.pendingAlignment')}
                  </span>
                )}
              </div>
              <div className="desktop-tx-alignment-slot" id={alignmentEditorSlotId(unit.id)} />
              {selected && props.selectedIds.length === 1 ? details(unit) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
