import type { PendingPlacement } from './usePendingWindow';
import { PanelButton } from '../components/ui/PanelButton';
import { nativeTextEdit } from '../desktop/nativeTextEdit';

import { featureFlags } from '../ai/config/featureFlags';
import { TimelineSegmentPeople } from '../components/TimelineSegmentRecordMarks';

import { readCardFormSelection } from '../utils/desktopFormTextSelection';
import type { TranscriptionMetadata } from './desktopTranscriptionMetadataTypes';
import { DesktopAddParagraphButton } from './DesktopTranscriptionSegmentAdd';
import { memo, type RefObject, type KeyboardEvent } from 'react';
import { t } from '../i18n';
import { pendingMarks } from './desktopPendingMarks';
import type { DesktopUntimedPendingGroups } from './DesktopUntimedPendingGroups';
import { alignmentEditorSlotId } from './desktopAlignmentDrag';
import { textKey } from './desktopTranscriptionTextKey';

import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { LayerCardRef } from './DesktopTranscriptionLayerRows';

type Queue = Parameters<typeof DesktopUntimedPendingGroups>[0];
interface PendingRowProps {
  props: Queue;
  live: RefObject<{ props: Queue; byId: Map<string, DesktopPlaybackUnit> }>;
  placement: PendingPlacement | undefined;
  unit: DesktopPlaybackUnit;
  position: number;
  selected: boolean;
  speaker: string | undefined;
  form: ReturnType<TranscriptionMetadata['paint']> | undefined;
  navigation: ReturnType<NonNullable<Queue['navigation']>>;
}

// Keep interactive rows live. Plain rows delegate events to the last committed
// queue so a new selection, command or navigation closure never goes stale.
function sameIdleRow(a: PendingRowProps, b: PendingRowProps) {
  if (
    a.selected ||
    b.selected ||
    a.props.editing?.unitId === a.unit.id ||
    b.props.editing?.unitId === b.unit.id
  )
    return false;
  const x = a.form,
    y = b.form;
  if (
    x?.people ||
    y?.people ||
    x?.languageRanges?.length ||
    y?.languageRanges?.length ||
    x?.formRanges?.length ||
    y?.formRanges?.length
  )
    return false;
  return (
    a.placement?.index === b.placement?.index &&
    a.placement?.count === b.placement?.count &&
    a.placement?.before === b.placement?.before &&
    a.placement?.after === b.placement?.after &&
    a.placement?.measure === b.placement?.measure &&
    a.props.layerId === b.props.layerId &&
    a.props.locale === b.props.locale &&
    a.position === b.position &&
    a.unit.id === b.unit.id &&
    a.unit.text === b.unit.text &&
    a.speaker === b.speaker &&
    !!x === !!y &&
    x?.noteCount === y?.noteCount &&
    x?.selfCertainty === y?.selfCertainty &&
    x?.grammarMark === y?.grammarMark &&
    x?.recipientLabel === y?.recipientLabel &&
    !!x?.onOpenRecord === !!y?.onOpenRecord &&
    !!x?.onOpenForm === !!y?.onOpenForm &&
    !!x?.onOpenLanguages === !!y?.onOpenLanguages &&
    a.navigation?.tabIndex === b.navigation?.tabIndex &&
    a.navigation?.['aria-description'] === b.navigation?.['aria-description']
  );
}

export const PendingRow = memo(function PendingRow({
  props,
  placement,
  live,
  unit,
  position,
  selected,
  speaker,
  form,
  navigation,
}: PendingRowProps) {
  const latestForm = () => live.current.props.metadata?.paint(unit.id, props.layerId);
  const latestNavigation = () => live.current.props.navigation?.(props.layerId, unit.id);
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
  const { renderLanguageReview, renderBadges, renderBody } = pendingMarks(props.locale);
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
  const card = { layerId: props.layerId, unitId: unit.id };

  const editing = props.editing?.layerId === props.layerId && props.editing.unitId === unit.id;
  return (
    <li
      ref={placement?.measure}
      data-index={placement?.index}
      aria-posinset={placement && placement.index + 1}
      aria-setsize={placement?.count}
      style={placement && { marginBlockStart: placement.before, marginBlockEnd: placement.after }}
      data-unit-id={unit.id}
      data-selected={selected}
      tabIndex={-1}
      onContextMenu={(event) => live.current.props.onMenu(unit.id, event)}
    >
      <div className="desktop-tx-alignment-row">
        <span className="desktop-tx-alignment-index">{String(position).padStart(2, '0')}</span>
        {featureFlags.desktopLayerRecordsEnabled && (
          <TimelineSegmentPeople
            locale={props.locale}
            speaker={speaker}
            people={form?.people}
            recipientLabel={form?.recipientLabel}
            onOpenRecord={
              form?.onOpenRecord ? (anchor) => latestForm()?.onOpenRecord?.(anchor) : undefined
            }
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
              data-timeline-target={navigation ? '' : undefined}
              tabIndex={navigation?.tabIndex}
              aria-description={navigation?.['aria-description']}
              onBlur={(event) => latestNavigation()?.onBlur?.(event)}
              onFocus={(event) => latestNavigation()?.onFocus?.(event)}
              onKeyDownCapture={(event) => latestNavigation()?.onKeyDownCapture?.(event)}
              aria-pressed={selected}
              title={unit.text}
              onClick={(event) => {
                if (form?.onOpenForm && readCardFormSelection(event.target, event.currentTarget))
                  return;
                if (
                  selected &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey &&
                  props.selectedIds.length === 1
                )
                  props.onStartEdit?.(card, unit.text);
                else live.current.props.onPick(live.current.byId.get(unit.id) ?? unit, event);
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
        {renderBadges(form && { ...form, onNoteClick: () => latestForm()?.onNoteClick() })}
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
}, sameIdleRow);
