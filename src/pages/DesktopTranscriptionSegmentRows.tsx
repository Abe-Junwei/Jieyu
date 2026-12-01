import { useEffect, useRef, useState } from 'react';
import { t, type Locale } from '../i18n';
import type { SegmentFilterGroup, SegmentFilterRow } from './desktopSegmentFilter';

/** Grouped segment rows: hit marks, layer excerpts, stale badges, and the hover preview. */
export function DesktopTranscriptionSegmentRows(props: {
  locale: Locale;
  groups: readonly SegmentFilterGroup[];
  speakers: readonly { id: string; name: string }[];
  selectedUnitId: string | null;
  onSelect: (unitId: string, layerId: string) => void;
}) {
  return (
    <div className="desktop-tx-segment__list">
      {props.groups.map((group) => (
        <section key={group.rootLayerId}>
          {group.showHeader ? (
            <p className="desktop-tx-segment__group">
              {group.name} {group.count}
            </p>
          ) : null}
          <ul className="desktop-tx-context__rows">
            {group.rows.map((row) => (
              <SegmentResultRow
                key={row.unitId}
                locale={props.locale}
                row={row}
                speaker={
                  props.speakers.find((speaker) => speaker.id === row.speakerId)?.name ??
                  t(props.locale, 'transcription.speaker.common.unassigned')
                }
                current={row.unitId === props.selectedUnitId}
                onSelect={() => props.onSelect(row.unitId, row.trackLayerId)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SegmentResultRow(props: {
  locale: Locale;
  row: SegmentFilterRow;
  speaker: string;
  current: boolean;
  onSelect: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const timer = useRef<number | null>(null);
  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);
  return (
    <li
      className="desktop-tx-segment__item"
      onMouseEnter={() => {
        clearTimer();
        timer.current = window.setTimeout(() => setPreview(true), 400);
      }}
      onMouseLeave={() => {
        clearTimer();
        setPreview(false);
      }}
    >
      <button
        type="button"
        className="desktop-tx-context__row"
        aria-current={props.current ? 'true' : undefined}
        onClick={props.onSelect}
        onFocus={() => setPreview(true)}
        onBlur={() => setPreview(false)}
      >
        <span className="desktop-tx-context__time">
          {cueRange(props.row.startMs, props.row.endMs)}
        </span>
        <span className="desktop-tx-segment__copy">
          <Highlighted text={props.row.body} ranges={props.row.bodyRanges} />
          {props.row.summaries.length > 0 ? (
            <span className="desktop-tx-segment__summary">
              {props.row.summaries
                .map((summary) => `${summary.layerName} · ${summary.excerpt}`)
                .join(' ')}
            </span>
          ) : null}
        </span>
        {props.row.stale ? (
          <span className="desktop-tx-segment__stale">
            {t(props.locale, 'app.desktopTranscription.segmentStale')}
          </span>
        ) : null}
      </button>
      {preview ? (
        <SegmentPreview locale={props.locale} row={props.row} speaker={props.speaker} />
      ) : null}
    </li>
  );
}

function SegmentPreview(props: { locale: Locale; row: SegmentFilterRow; speaker: string }) {
  const certainties = [
    ...new Set(
      props.row.preview.flatMap((layer) => (layer.certainty === null ? [] : [layer.certainty])),
    ),
  ];
  return (
    <div className="desktop-tx-segment__preview" role="tooltip">
      <p>
        {cueRange(props.row.startMs, props.row.endMs)} {props.speaker}
      </p>
      {props.row.preview.map((layer) => (
        <p key={layer.layerId}>
          <span>{layer.layerName}</span> <Highlighted text={layer.text} ranges={layer.ranges} />
        </p>
      ))}
      <p>
        {certainties.map((id) => certaintyLabel(props.locale, id)).join(' · ') ||
          t(props.locale, 'workspace.annotation.selfCertaintyNone')}
      </p>
      <p>
        {props.row.noteTexts.length > 0
          ? props.row.noteTexts.join(' ')
          : t(props.locale, 'app.desktopTranscription.segmentNotesAbsent')}
      </p>
    </div>
  );
}

function Highlighted(props: { text: string; ranges: readonly [number, number][] }) {
  if (props.ranges.length === 0) return <>{props.text}</>;
  const parts: Array<string | { start: number; end: number }> = [];
  let cursor = 0;
  for (const [start, end] of props.ranges) {
    if (start > cursor) parts.push(props.text.slice(cursor, start));
    parts.push({ start, end });
    cursor = end;
  }
  if (cursor < props.text.length) parts.push(props.text.slice(cursor));
  return (
    <>
      {parts.map((part) =>
        typeof part === 'string' ? (
          part
        ) : (
          <mark key={part.start}>{props.text.slice(part.start, part.end)}</mark>
        ),
      )}
    </>
  );
}

function cueRange(startMs: number | null, endMs: number | null): string {
  if (startMs === null) return '';
  const end = endMs === null ? '' : `–${cue(endMs)}`;
  return `${cue(startMs)}${end}`;
}

function cue(ms: number): string {
  const total = Math.max(0, ms / 1000);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

function certaintyLabel(
  locale: Locale,
  id: NonNullable<SegmentFilterRow['preview'][number]['certainty']>,
): string {
  if (id === 'certain') return t(locale, 'transcription.unit.selfCertainty.certain');
  if (id === 'uncertain') return t(locale, 'transcription.unit.selfCertainty.uncertain');
  return t(locale, 'transcription.unit.selfCertainty.notUnderstood');
}
