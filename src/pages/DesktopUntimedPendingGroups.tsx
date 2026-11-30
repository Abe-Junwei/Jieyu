import { useEffect, useState, type KeyboardEvent } from 'react';
import { t, tf, type Locale } from '../i18n';
import { textKey } from './desktopTranscriptionTextKey';
import type { UntimedGroup } from './desktopUntimedGroups';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
/** Expand the full structural run without fabricating room on the waveform. */
export function DesktopUntimedGroups(props: {
  locale: Locale;
  disabled?: boolean;
  layerId: string;
  groups: readonly UntimedGroup[];
  selectedIds: readonly string[];
  draft: { unitId: string; text: string } | null;
  onPick: (
    unit: DesktopPlaybackUnit,
    event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean },
  ) => void;
  onEdit: (key: string, text: string, saved: string) => void;
  onCommit: () => void;
  onCompose: (value: boolean) => void;
  onNext?: ((layerId: string, id: string, text: string, saved: string) => void) | undefined;
  onAssign?: ((id: string) => void) | undefined;
  onMenu: (id: string, event: React.MouseEvent<HTMLElement>) => void;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const primary = props.selectedIds[0];
  const selectedGroup = props.groups.find((group) =>
    group.units.some((unit) => unit.id === primary),
  )?.id;
  useEffect(() => {
    if (selectedGroup)
      setOpen((current) =>
        current[selectedGroup] ? current : { ...current, [selectedGroup]: true },
      );
  }, [selectedGroup, primary]);
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>, unit: DesktopPlaybackUnit) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey && props.onNext) {
      event.preventDefault();
      props.onNext(props.layerId, unit.id, event.currentTarget.value, unit.text);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onEdit(textKey(props.layerId, unit.id), unit.text, unit.text);
      event.currentTarget.blur();
    }
  }
  return (
    <>
      {props.groups.map((group) => (
        <section className="desktop-tx-pending-group" data-layer-id={props.layerId} key={group.id}>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={Boolean(open[group.id])}
            onClick={() => setOpen((current) => ({ ...current, [group.id]: !current[group.id] }))}
          >
            {tf(props.locale, 'app.desktopTranscription.untimedGroup', {
              count: group.units.length,
            })}
          </button>
          {open[group.id] ? (
            <ol>
              {group.units.map((unit) => {
                const key = textKey(props.layerId, unit.id),
                  selected = props.selectedIds.includes(unit.id);
                const text = props.draft?.unitId === key ? props.draft.text : unit.text;
                return (
                  <li
                    key={unit.id}
                    data-unit-id={unit.id}
                    tabIndex={-1}
                    onContextMenu={(event) => props.onMenu(unit.id, event)}
                  >
                    <button
                      type="button"
                      className="btn btn-secondary"
                      aria-pressed={selected}
                      title={unit.text}
                      onClick={(event) => props.onPick(unit, event)}
                    >
                      {unit.text || t(props.locale, 'app.desktopTranscription.untimedLabel')}
                    </button>
                    {props.onAssign ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => props.onAssign?.(unit.id)}
                      >
                        {t(props.locale, 'app.desktopTranscription.assignTime')}
                      </button>
                    ) : null}
                    {selected ? (
                      <textarea
                        className="timeline-annotation-input"
                        disabled={props.disabled === true}
                        autoFocus={unit.id === primary}
                        rows={Math.min(8, Math.max(2, text.split('\n').length))}
                        value={text}
                        onChange={(event) => props.onEdit(key, event.target.value, unit.text)}
                        onBlur={props.onCommit}
                        onCompositionStart={() => props.onCompose(true)}
                        onCompositionEnd={() => props.onCompose(false)}
                        onKeyDown={(event) => keyDown(event, unit)}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
        </section>
      ))}
    </>
  );
}
