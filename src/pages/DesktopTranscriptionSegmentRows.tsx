import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { SelfCertaintyIcon } from '../components/SelfCertaintyIcon';
import { NoteDocumentIcon } from '../components/NoteDocumentIcon';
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
                people={props.speakers}
                speaker={
                  props.speakers.find((speaker) => speaker.id === row.speakerId)?.name ??
                  t(props.locale, 'app.desktopTranscription.segmentSpeakerUnassigned')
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
  people: readonly { id: string; name: string }[];
  current: boolean;
  onSelect: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const previewId = useId();
  const certainty =
    props.row.preview.find((layer) => layer.layerId === props.row.bodyLayerId)?.certainty ?? null;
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
        ref={anchor}
        aria-describedby={preview ? previewId : undefined}
        className="desktop-tx-context__row"
        aria-current={props.current ? 'true' : undefined}
        onClick={props.onSelect}
        onFocus={() => setPreview(true)}
        onBlur={() => setPreview(false)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          clearTimer();
          setPreview(false);
        }}
      >
        <span className="desktop-tx-context__time">
          {props.row.startMs === null ? '' : cue(props.row.startMs)}
        </span>
        <span className="desktop-tx-segment__copy">
          <span className="desktop-tx-context__name">
            <Highlighted text={props.row.body} ranges={props.row.bodyRanges} />
          </span>
          {props.row.summaries.length > 0 ? (
            <span className="desktop-tx-segment__summary">
              {props.row.summaries
                .map((summary) => `${summary.layerName} · ${summary.excerpt}`)
                .join(' ')}
            </span>
          ) : null}
        </span>
        <span className="desktop-tx-segment__metadata">
          {props.row.speakerId !== null ? (
            <span className="desktop-tx-segment__speaker">{props.speaker}</span>
          ) : null}
          {certainty ? (
            <SelfCertaintyIcon
              certainty={certainty}
              ariaLabel={`${t(props.locale, 'app.desktopTranscription.segmentCertaintyLabel')} · ${certaintyLabel(props.locale, certainty)}`}
            />
          ) : null}
          {props.row.noteTexts.length > 0 ? (
            <NoteDocumentIcon
              className="desktop-tx-segment__note"
              ariaLabel={t(props.locale, 'app.desktopTranscription.segmentNotesPresent')}
            />
          ) : null}
        </span>
        {props.row.stale ? (
          <span className="desktop-tx-segment__stale">
            {t(props.locale, 'app.desktopTranscription.segmentStale')}
          </span>
        ) : null}
      </button>
      {preview ? (
        <SegmentPreview
          id={previewId}
          anchor={anchor}
          locale={props.locale}
          row={props.row}
          people={props.people}
          speaker={props.speaker}
        />
      ) : null}
    </li>
  );
}

function SegmentPreview(props: {
  id: string;
  anchor: RefObject<HTMLButtonElement | null>;
  locale: Locale;
  row: SegmentFilterRow;
  speaker: string;
  people: readonly { id: string; name: string }[];
}) {
  const popupRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const popup = popupRef.current;
    const anchor = props.anchor.current;
    if (!popup || !anchor) return;
    if (typeof popup.showPopover === 'function') popup.showPopover();
    else popup.removeAttribute('popover');
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8))}px`;
      popup.style.top = `${Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - popup.offsetHeight - 8))}px`;
    };
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [props.anchor]);
  return (
    <div
      ref={popupRef}
      id={props.id}
      className="desktop-tx-segment__preview"
      popover="manual"
      role="tooltip"
    >
      <dl className="desktop-tx-segment__facts">
        <dt>{t(props.locale, 'app.desktopTranscription.segmentTime')}</dt>
        <dd>
          {cueRange(props.row.startMs, props.row.endMs) ||
            t(props.locale, 'app.desktopTranscription.untimedLabel')}
        </dd>
        <dt>{t(props.locale, 'app.desktopTranscription.segmentSpeaker')}</dt>
        <dd>{props.speaker}</dd>
        {featureFlags.desktopInterlocutorsEnabled && (
          <>
            <dt>{t(props.locale, 'workspace.annotation.addressee')}</dt>
            <dd>
              {props.row.audience
                ? t(
                    props.locale,
                    props.row.audience === 'everyone'
                      ? 'app.desktopTranscription.recipientEveryone'
                      : 'app.desktopTranscription.recipientUnknown',
                  )
                : props.row.recipientIds
                    ?.map((id) => props.people.find((person) => person.id === id)?.name)
                    .filter(Boolean)
                    .join(props.locale === 'zh-CN' ? '、' : ', ') ||
                  t(props.locale, 'app.interlocutorFilter.blank')}
            </dd>
          </>
        )}
      </dl>
      {featureFlags.desktopInterlocutorsEnabled && props.row.parentUnitId && (
        <p>{t(props.locale, 'app.interlocutor.inherited')}</p>
      )}
      {props.row.preview.map((layer) => (
        <section key={layer.layerId} className="desktop-tx-segment__preview-layer">
          <p className="desktop-tx-segment__group">{layer.layerName}</p>
          <p>
            <Highlighted
              text={layer.text || t(props.locale, 'app.desktopTranscription.segmentEmptyText')}
              ranges={layer.ranges}
            />
          </p>
          <dl className="desktop-tx-segment__facts">
            <dt>{t(props.locale, 'app.desktopTranscription.segmentCertaintyLabel')}</dt>
            <dd>
              {layer.certainty ? (
                <>
                  <SelfCertaintyIcon certainty={layer.certainty} />
                  {certaintyLabel(props.locale, layer.certainty)}
                </>
              ) : (
                t(props.locale, 'app.desktopTranscription.segmentCertaintyUnset')
              )}
            </dd>
          </dl>
        </section>
      ))}
      <dl className="desktop-tx-segment__facts desktop-tx-segment__preview-notes">
        <dt>{t(props.locale, 'app.desktopTranscription.segmentNotes')}</dt>
        <dd>
          {props.row.noteTexts.length > 0
            ? props.row.noteTexts.map((note, index) => <p key={index}>{note}</p>)
            : t(props.locale, 'app.desktopTranscription.segmentNotesAbsent')}
        </dd>
      </dl>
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
