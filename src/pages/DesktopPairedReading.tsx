import { DesktopAddParagraphButton, DesktopEmptyTextLayer } from './DesktopTranscriptionSegmentAdd';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import {
  getTranscriptionPlaybackClockSnapshot,
  subscribeTranscriptionPlaybackClock,
} from '../hooks/transcription/transcriptionPlaybackClock';
import { t, type Locale } from '../i18n';
import { desktopAnnotationStyle } from '../utils/layerDisplayStyle';
import { JIEYU_ICON_WAVE } from '../utils/jieyuIcon';
import {
  DesktopPairedReadingCell,
  useDesktopPairedReadingEditing,
  type PairedReadingEditInput,
} from './DesktopPairedReadingCell';
import type { useDesktopTranscriptionEdgeController } from './useDesktopTranscriptionEdgeController';
import {
  DesktopPairedReadingColumnResize,
  readPairedSourceWidth,
} from './DesktopPairedReadingColumnResize';
import {
  DesktopPairedReadingLayerStyle,
  type PairedLayerManagement,
} from './DesktopPairedReadingLayerStyle';
import type { LayerStyleChange } from './DesktopTranscriptionLayerStyleMenu';
import type { TranscriptionMetadata } from './useDesktopTranscriptionMetadataController';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import { useDismissDetails } from './DesktopTranscriptionWorkspaceControls';
import {
  desktopSourceSpellings,
  desktopTranslationLayers,
  projectDesktopPairedReading,
} from './desktopPairedReadingProjection';
import {
  formatPlaybackTime,
  type DesktopPlaybackUnit,
} from './useDesktopTranscriptionMediaController';
import '../styles/pages/desktop-paired-reading.css';

export function DesktopPairedReadingToggle({
  locale,
  paired,
  onToggle,
}: {
  locale: Locale;
  paired: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <svg
        className="desktop-paired-rail__backdrop"
        width="44"
        height="78"
        viewBox="0 0 44 78"
        aria-hidden="true"
      >
        <path
          fill="currentColor"
          d="M6 0H38Q44 0 44 6V35C44 43 36 49 36 57V72Q36 78 30 78H6Q0 78 0 72V6Q0 0 6 0Z"
        />
      </svg>
      <IconTipButton
        className="desktop-paired-rail__toggle"
        aria-pressed={paired}
        label={t(
          locale,
          paired
            ? 'transcription.toolbar.switchToHorizontalView'
            : 'transcription.toolbar.switchToVerticalView',
        )}
        onClick={onToggle}
      >
        <JieyuIcon name={paired ? 'Rows3' : 'Columns2'} />
      </IconTipButton>
    </>
  );
}

type PairedRow = ReturnType<typeof projectDesktopPairedReading>[number];

function playbackUnit(row: PairedRow): DesktopPlaybackUnit {
  const { source, startMs, endMs } = row;
  return {
    id: source.id,
    text: source.text,
    timed: startMs !== null && endMs !== null && endMs > startMs,
    startTime: (startMs ?? 0) / 1000,
    endTime: (endMs ?? 0) / 1000,
  };
}

function bodyStyle(layer: DesktopProjectRead['layers'][number] | undefined) {
  return (
    layer &&
    desktopAnnotationStyle({
      displayFont: layer.displayFont,
      displayFontSize: layer.displayFontSize,
      displayBold: layer.displayBold,
      displayItalic: layer.displayItalic,
      scriptTag: layer.orthographyScriptTag,
      languageId: layer.languageId,
    })
  );
}

export function DesktopPairedReading(props: {
  locale: Locale;
  model: DesktopProjectRead;
  visibleLayers: DesktopProjectRead['layers'] | undefined;
  selectedIds: readonly string[];
  speakerName: (speakerId: string | null) => string;
  followHost: HTMLSpanElement | null;
  isPlaying: boolean;
  canPlay: boolean;
  auditionRange: { start: number; end: number } | null;
  editRequest: { layerId: string; unitId: string; nonce: string } | null;
  onAdd?: ((layerId: string, unitId?: string) => void) | undefined;
  addDisabled: boolean;
  edit: PairedReadingEditInput;
  onLayerStyle: (layerId: string, change: LayerStyleChange) => void;
  onSwitchSource: (layerId: string) => void;
  management: Omit<PairedLayerManagement, 'model'>;
  metadata?: TranscriptionMetadata | undefined;
  menuRef: React.RefObject<
    ReturnType<typeof useDesktopTranscriptionEdgeController>['openMenu'] | null
  >;
  onSelect: (unit: DesktopPlaybackUnit, modifiers: React.MouseEvent) => void;
  onPlay: (unit: DesktopPlaybackUnit, current: boolean) => void;
}) {
  const { locale, model, visibleLayers, selectedIds, followHost, isPlaying, canPlay } = props;
  const [sourceTextId, setSourceTextId] = useState<string | null>(null);
  const [sourceWidth, setSourceWidth] = useState(readPairedSourceWidth);
  const [translationId, setTranslationId] = useState<string | null>(null);
  const [following, setFollowing] = useState(true);
  const editing = useDesktopPairedReadingEditing(props.edit, () => setFollowing(false));
  const handledEditRequest = useRef<string | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const sourceMenu = useRef<HTMLDetailsElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const activeRow = useRef<HTMLDivElement>(null);
  const expectedScroll = useRef(0);
  const source =
    model.layers.find(
      (layer) =>
        layer.id === model.layerId &&
        layer.contentType === 'transcription' &&
        layer.tierType === 'time-aligned' &&
        layer.modality === 'text',
    ) ??
    model.layers.find(
      (layer) =>
        layer.tierType === 'time-aligned' &&
        layer.contentType === 'transcription' &&
        layer.modality === 'text',
    );
  const independent = model.layers.filter(
    (layer) =>
      layer.tierType === 'time-aligned' &&
      layer.modality === 'text' &&
      layer.contentType === 'transcription',
  );
  const spellings = source ? desktopSourceSpellings(model, source.id) : [];
  const sourceText =
    model.layers.find(
      (layer) =>
        layer.id === sourceTextId && spellings.some((spelling) => spelling.id === layer.id),
    ) ?? source;
  const management = { ...props.management, model };
  const sourceId = source?.id;
  const { rows, options, translation } = useMemo(() => {
    if (!sourceId) return { rows: [], options: [], translation: undefined };
    const choices = desktopTranslationLayers(model, sourceId);
    const target = choices.find((layer) => layer.id === translationId) ?? choices[0];
    const visible = visibleLayers?.find((layer) => layer.id === sourceId);
    return {
      options: model.layers.filter((layer) => choices.some((choice) => choice.id === layer.id)),
      translation: model.layers.find((layer) => layer.id === target?.id),
      rows: projectDesktopPairedReading(
        model,
        sourceId,
        target?.id ?? null,
        visibleLayers ? new Set(visible?.units.map((unit) => unit.id)) : undefined,
        sourceText?.id,
      ),
    };
  }, [model, sourceId, sourceText?.id, translationId, visibleLayers]);
  const fontScope = useId();
  const fontSheet = useRef<HTMLStyleElement>(null);
  useLayoutEffect(() => {
    const sheet = fontSheet.current?.sheet;
    if (!sheet) return;
    const scope = `#${CSS.escape(fontScope)}`;
    sheet.insertRule(`${scope} { --desktop-paired-source-width: ${sourceWidth}%; }`);
    const columns = [
      ['source', sourceText],
      ['translation', translation],
    ] as const;
    for (const [column, layer] of columns) {
      const index = sheet.insertRule(
        `${scope} .desktop-paired-reading__${column} :is(.desktop-paired-reading__cell, .desktop-paired-reading__input) {}`,
        sheet.cssRules.length,
      );
      const rule = sheet.cssRules[index] as CSSStyleRule;
      Object.assign(rule.style, bodyStyle(layer));
    }
    return () => {
      while (sheet.cssRules.length > 0) sheet.deleteRule(0);
    };
  }, [fontScope, sourceText, sourceWidth, translation]);
  useDismissDetails(menu, translation !== undefined);
  useDismissDetails(sourceMenu, sourceText !== undefined);
  useEffect(() => {
    const request = props.editRequest;
    if (!request || handledEditRequest.current === request.nonce || props.edit.disabled) return;
    const row = rows.find(
      ({ source }) => source.id === request.unitId && source.layerId === request.layerId,
    );
    if (!row) return;
    handledEditRequest.current = request.nonce;
    setSourceTextId(null);
    editing.open({ layerId: request.layerId, unitId: row.source.id, text: row.source.text });
  }, [props.editRequest, props.edit.disabled, rows, editing]);
  const currentSnapshot = () => {
    const ms = getTranscriptionPlaybackClockSnapshot() * 1000;
    return (
      rows.find(
        (row) => row.startMs !== null && row.endMs !== null && row.startMs <= ms && ms < row.endMs,
      )?.source.id ?? null
    );
  };
  const current = useSyncExternalStore(subscribeTranscriptionPlaybackClock, currentSnapshot);
  const revealRow = (row: HTMLElement | null | undefined) => {
    const scroller = viewport.current;
    if (!row || !scroller) return;
    const bounds = scroller.getBoundingClientRect();
    const target = row.getBoundingClientRect();
    const headerHeight = scroller.querySelector('header')?.getBoundingClientRect().height ?? 0;
    const top = bounds.top + headerHeight;
    if (target.top < top || (target.top > top && target.bottom > bounds.bottom)) {
      scroller.scrollTop += target.top - top;
      expectedScroll.current = scroller.scrollTop;
    }
  };
  useEffect(() => {
    if (following && isPlaying) revealRow(activeRow.current);
  }, [current, following, isPlaying]);

  const selectionTarget = selectedIds[0];
  const selectedId = rows.find(
    (row) =>
      row.source.id === selectionTarget ||
      row.translations.some((cell) => cell.unitId === selectionTarget),
  )?.source.id;
  useEffect(() => {
    if (!selectedId) return;
    revealRow(
      viewport.current?.querySelector<HTMLElement>(
        `[data-paired-unit="${CSS.escape(selectedId)}"]`,
      ),
    );
  }, [selectedId]);

  return (
    <div
      id={fontScope}
      className="desktop-paired-reading"
      ref={viewport}
      onScroll={(event) => {
        const next = event.currentTarget.scrollTop;
        if (next !== expectedScroll.current) setFollowing(false);
        expectedScroll.current = next;
      }}
    >
      <style ref={fontSheet} />
      {followHost &&
        createPortal(
          <IconTipButton
            className="desktop-tx-icon desktop-paired-follow"
            aria-pressed={following}
            disabled={!canPlay || rows.length === 0}
            label={t(
              locale,
              following
                ? 'app.desktopTranscription.pauseFollowing'
                : 'app.desktopTranscription.resumeFollowing',
            )}
            onClick={() => {
              if (!following) revealRow(activeRow.current);
              setFollowing(!following);
            }}
          >
            <JieyuIcon
              name={following ? 'Crosshair' : 'ArrowUpToLine'}
              className={JIEYU_ICON_WAVE}
            />
          </IconTipButton>,
          followHost,
        )}
      <header className="desktop-paired-reading__grid desktop-paired-reading__header">
        <DesktopPairedReadingLayerStyle
          layer={sourceText}
          locale={locale}
          onApply={props.onLayerStyle}
          onLeave={editing.leave}
          management={management}
        >
          <span className="desktop-paired-reading__column-label">
            {t(locale, 'transcription.pairedReading.sourceHeader')}
          </span>
          {sourceText && (
            <details className="desktop-tx-view" ref={sourceMenu}>
              <summary className="desktop-tx-view-trigger">
                <span className="desktop-paired-reading__layer-name">
                  {layerLabel(sourceText.name, locale, sourceText.id)}
                </span>
                <JieyuIcon name="ChevronDown" className={JIEYU_ICON_WAVE} />
              </summary>
              <div
                className="desktop-tx-menu"
                role="menu"
                aria-label={t(locale, 'transcription.pairedReading.sourceHeader')}
              >
                {[
                  {
                    label: t(locale, 'app.desktopTranscription.pairedIndependentSources'),
                    options: independent,
                    variant: false,
                  },
                  {
                    label: t(locale, 'app.desktopTranscription.pairedSourceSpellings'),
                    options: spellings,
                    variant: true,
                  },
                ]
                  .filter((group) => group.options.length > 0)
                  .map((group) => (
                    <div role="group" aria-label={group.label} key={group.label}>
                      <div className="desktop-paired-reading__menu-caption">{group.label}</div>
                      {group.options.map((layer) => (
                        <button
                          key={layer.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={layer.id === sourceText.id}
                          className={layer.id === sourceText.id ? 'is-on' : undefined}
                          onClick={() =>
                            editing.leave(() => {
                              if (!group.variant && layer.id !== sourceId) {
                                setTranslationId(translation?.id ?? null);
                                props.onSwitchSource(layer.id);
                              }
                              setSourceTextId(group.variant ? layer.id : null);
                              if (sourceMenu.current) sourceMenu.current.open = false;
                            })
                          }
                        >
                          {layerLabel(
                            model.layers.find((item) => item.id === layer.id)?.name,
                            locale,
                            layer.id,
                          )}
                        </button>
                      ))}
                    </div>
                  ))}
              </div>
            </details>
          )}
        </DesktopPairedReadingLayerStyle>
        <DesktopPairedReadingLayerStyle
          layer={translation}
          locale={locale}
          onApply={props.onLayerStyle}
          onLeave={editing.leave}
          management={management}
          translation
        >
          <span className="desktop-paired-reading__column-label">
            {t(locale, 'transcription.pairedReading.translationHeader')}
          </span>
          {translation ? (
            <details className="desktop-tx-view" ref={menu}>
              <summary className="desktop-tx-view-trigger">
                <span className="desktop-paired-reading__layer-name">
                  {layerLabel(translation.name, locale, translation.id)}
                </span>
                <JieyuIcon name="ChevronDown" className={JIEYU_ICON_WAVE} />
              </summary>
              <div
                className="desktop-tx-menu"
                role="menu"
                aria-label={t(locale, 'transcription.pairedReading.translationHeader')}
              >
                {options.map((layer) => (
                  <button
                    type="button"
                    role="menuitemradio"
                    key={layer.id}
                    aria-checked={layer.id === translation.id}
                    className={layer.id === translation.id ? 'is-on' : undefined}
                    onClick={() => {
                      editing.leave(() => {
                        setTranslationId(layer.id);
                        if (!menu.current) return;
                        menu.current.open = false;
                        menu.current.querySelector('summary')?.focus();
                      });
                    }}
                  >
                    {layerLabel(layer.name, locale, '')}
                  </button>
                ))}
              </div>
            </details>
          ) : (
            <span>{t(locale, 'app.desktopTranscription.noPairedTranslation')}</span>
          )}
        </DesktopPairedReadingLayerStyle>
        <DesktopPairedReadingColumnResize
          value={sourceWidth}
          onResize={setSourceWidth}
          locale={locale}
        />
      </header>
      {sourceId && props.onAdd && rows.length === 0 && !visibleLayers && (
        <DesktopEmptyTextLayer
          layerId={sourceId}
          disabled={props.addDisabled}
          onAdd={props.onAdd}
        />
      )}
      {rows.map((row) => {
        const unit = playbackUnit(row);
        const playing = isPlaying && current === unit.id;
        const auditioning =
          isPlaying &&
          props.auditionRange?.start === unit.startTime &&
          props.auditionRange.end === unit.endTime;
        const add = row.sourceCell.layerId === row.source.layerId ? props.onAdd : undefined;
        const speaker = props.speakerName(row.source.speakerId ?? null);
        const selected =
          selectedIds.includes(unit.id) ||
          row.translations.some((cell) => selectedIds.includes(cell.unitId));
        return (
          <div
            key={unit.id}
            ref={current === unit.id ? activeRow : null}
            className="desktop-paired-reading__grid desktop-paired-reading__row"
            data-paired-unit={unit.id}
            data-selected={selected}
            data-playing={playing}
          >
            <div className="desktop-paired-reading__source">
              <div className="desktop-paired-reading__time">
                {unit.timed ? (
                  <IconTipButton
                    className="desktop-tx-icon"
                    label={t(
                      locale,
                      auditioning
                        ? 'transcription.wave.toolbar.pause'
                        : 'transcription.wave.toolbar.play',
                    )}
                    disabled={!canPlay}
                    onClick={() => props.onPlay(unit, auditioning)}
                  >
                    <JieyuIcon name={auditioning ? 'Pause' : 'Play'} className={JIEYU_ICON_WAVE} />
                  </IconTipButton>
                ) : null}
                {unit.timed
                  ? formatPlaybackTime(unit.startTime)
                  : t(locale, 'app.desktopTranscription.untimedLabel')}
                {speaker && <span className="desktop-paired-reading__speaker">{speaker}</span>}
                {add && (
                  <DesktopAddParagraphButton
                    disabled={props.addDisabled}
                    onAdd={() => editing.leave(() => add(row.source.layerId, unit.id))}
                  />
                )}
              </div>
              <DesktopPairedReadingCell
                cell={{
                  ...row.sourceCell,
                  text: row.source.skipProcessing
                    ? t(locale, 'transcription.action.skipProcessingMarked')
                    : row.sourceCell.text,
                }}
                locale={locale}
                continueText={add !== undefined && !unit.timed}
                selected={selected}
                metadata={props.metadata?.paint(unit.id, row.sourceCell.layerId)}
                editing={editing}
                disabled={row.source.skipProcessing === true}
                onSelect={(event) => props.onSelect(unit, event)}
                onContextMenu={(event) =>
                  editing.leave(() =>
                    props.menuRef.current?.(
                      unit.id,
                      event,
                      sourceText?.id !== sourceId ? sourceText?.id : undefined,
                      sourceText?.id !== sourceId
                        ? layerLabel(sourceText?.name, locale, '')
                        : undefined,
                      undefined,
                      true,
                    ),
                  )
                }
              />
            </div>
            <div className="desktop-paired-reading__translation">
              {row.translations.map((cell) => (
                <DesktopPairedReadingCell
                  key={cell.unitId}
                  cell={cell}
                  translation
                  locale={locale}
                  selected={selected}
                  metadata={props.metadata?.paint(cell.unitId, cell.layerId)}
                  editing={editing}
                  onSelect={(event) => props.onSelect(unit, event)}
                  onContextMenu={(event) =>
                    editing.leave(() =>
                      props.menuRef.current?.(
                        cell.unitId,
                        event,
                        cell.layerId,
                        layerLabel(translation?.name, locale, ''),
                        cell.unitId !== unit.id,
                        true,
                      ),
                    )
                  }
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
