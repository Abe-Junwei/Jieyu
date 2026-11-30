import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { t, tf, type Locale } from '../i18n';
import { textKey } from './desktopTranscriptionTextKey';
import type { UntimedGroup } from './desktopUntimedGroups';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { LayerCardRef, LayerRowLayer } from './DesktopTranscriptionLayerRows';

/** One structural queue per time owner; associated content stays with its host unit. */
export function DesktopUntimedGroups(props: {
  locale: Locale;
  header?: ReactNode;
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
  onEdit: (key: string, text: string, saved: string) => void;
  onCommit: () => void;
  onCompose: (value: boolean) => void;
  onNext?: ((layerId: string, id: string, text: string, saved: string) => void) | undefined;
  onAssign?: ((id: string) => void) | undefined;
  onMenu: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  onRelatedMenu?: (card: LayerCardRef, name: string, event: React.MouseEvent<HTMLElement>) => void;
  audioTools?: (layerId: string, id: string) => ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const units = props.groups.flatMap((group) => group.units);
  const all = props.allUnits ?? units;
  const primary = props.selectedIds[0];
  const selectedUnit = units.find((unit) => unit.id === primary);
  const inspected = all.find((unit) => unit.id === primary && unit.timed !== false);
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
  function content(card: LayerCardRef, saved: string, label?: string) {
    const key = textKey(card.layerId, card.unitId);
    const editing = props.editing?.layerId === card.layerId && props.editing.unitId === card.unitId;
    return editing ? (
      <textarea
        className="desktop-tx-alignment-editor"
        aria-label={label ?? t(props.locale, 'app.desktopTranscription.alignmentBody')}
        disabled={props.disabled === true}
        autoFocus
        rows={1}
        value={props.draft?.unitId === key ? props.draft.text : saved}
        onChange={(event) => props.onEdit(key, event.target.value, saved)}
        onBlur={props.onCommit}
        onCompositionStart={() => props.onCompose(true)}
        onCompositionEnd={() => props.onCompose(false)}
        onKeyDown={(event) => keyDown(event, card, saved)}
      />
    ) : (
      <button
        type="button"
        className="desktop-tx-alignment-content"
        disabled={props.disabled === true}
        onClick={() => props.onStartEdit?.(card, saved)}
      >
        {saved || t(props.locale, 'app.desktopTranscription.alignmentEmptyText')}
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
                {layer.modality === 'audio'
                  ? props.audioTools?.(layer.id, unit.id)
                  : content(relatedCard, related.text, name)}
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
      <header className="desktop-tx-alignment-list__head">
        {props.header ?? <h3>{t(props.locale, 'app.desktopTranscription.pendingAlignment')}</h3>}
        <span>
          {tf(
            props.locale,
            props.header
              ? 'app.desktopTranscription.untimedGroup'
              : 'app.desktopTranscription.pendingCount',
            { count: units.length },
          )}
        </span>
        <p>{t(props.locale, 'app.desktopTranscription.alignmentHint')}</p>
        {props.onAssign ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={props.disabled === true || !selectedUnit || props.selectedIds.length !== 1}
            onClick={() => selectedUnit && props.onAssign?.(selectedUnit.id)}
          >
            {t(props.locale, 'app.desktopTranscription.assignTime')}
          </button>
        ) : null}
      </header>
      {inspected && props.selectedIds.length === 1 ? (
        <div className="desktop-tx-alignment-inspected">{details(inspected)}</div>
      ) : null}
      <ol className="desktop-tx-alignment-list__rows">
        {units.map((unit) => {
          const selected = props.selectedIds.includes(unit.id);
          const card = { layerId: props.layerId, unitId: unit.id };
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
                {editing ? (
                  content(card, unit.text)
                ) : (
                  <button
                    type="button"
                    className="desktop-tx-alignment-content"
                    aria-pressed={selected}
                    title={unit.text}
                    onClick={(event) =>
                      selected &&
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      props.selectedIds.length === 1
                        ? props.onStartEdit?.(card, unit.text)
                        : props.onPick(unit, event)
                    }
                  >
                    {unit.text || t(props.locale, 'app.desktopTranscription.untimedLabel')}
                  </button>
                )}
                <span className="desktop-tx-alignment-state">
                  {t(props.locale, 'app.desktopTranscription.pendingAlignment')}
                </span>
              </div>
              {selected && props.selectedIds.length === 1 ? details(unit) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
