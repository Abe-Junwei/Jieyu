import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { DesktopTextLanguagePreview } from '../components/desktop/DesktopTextLanguagePreview';
import type { TextLanguageRange } from '../app/desktopProjectReadPageAccess';
import {
  MergeRecordFields,
  mergeRecordChoice,
  type MergeRecordSelection,
} from './DesktopRecordTransformFields';
import type { MergeRecordChoice, MergeRecordConflict } from '../app/desktopProjectReadPageAccess';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import { useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { TEXT_AUDIO_CAP } from '../utils/textAudioCap';
import { t, tf, type Locale } from '../i18n';
import { JIEYU_ICON_WAVE } from '../utils/jieyuIcon';

export interface MergeClipView {
  id: string;
  unitId: string;
  layerId: string;
  fileId: string;
}

/** Kept clips on one target text row, after dropping chosen ids and duplicate files. */
export function keptOnFullestRow(
  earlier: readonly MergeClipView[],
  later: readonly MergeClipView[],
  discard: readonly string[],
): number {
  const dropped = new Set(discard);
  const files = new Map<string, Set<string>>();
  for (const clip of [...earlier, ...later]) {
    if (dropped.has(clip.id)) continue;
    const row = files.get(clip.layerId) ?? new Set<string>();
    row.add(clip.fileId);
    files.set(clip.layerId, row);
  }
  let fullest = 0;
  for (const row of files.values()) fullest = Math.max(fullest, row.size);
  return fullest;
}

export interface MergePreviewView {
  recipientConflict?: {
    unitId: string;
    recipientIds: string[];
    audience: 'everyone' | 'unknown' | null;
  }[];
  recordConflicts?: MergeRecordConflict[];
  recordCount?: number;
  unitIds?: string[];
  texts?: {
    layerId: string;
    name: Record<string, string>;
    official: string;
    draft: string | null;
    result: string;
    formRanges?: readonly import('../app/desktopProjectReadPageAccess').SegmentFormRange[];
    languageRanges?: TextLanguageRange[];
    languageNames?: Record<string, Record<string, string>>;
    defaultLanguageId?: string;
    draftNeedsReview?: boolean;
  }[];
  keepId: string;
  removeId: string;
  gapMs: number;
  droppedTimes?: {
    unitId: string;
    layerName?: Record<string, string>;
    text?: string;
    startMs: number;
    endMs: number;
  }[];
  noteCount: number;
  separator: string;
  baseline: string;
  earlier: MergeClipView[];
  later: MergeClipView[];
}

const CAP = TEXT_AUDIO_CAP;

export function DesktopTranscriptionMergeDialog(props: {
  locale: Locale;
  sessionId: string;
  preview: MergePreviewView;
  stale: boolean;
  busy?: boolean;
  allowCancel?: boolean;
  unknown?: boolean;
  error?: string | null;
  desktopCall: (sessionId: string, method: string, args: unknown) => Promise<unknown>;
  onCancel: () => void;
  onConfirm: (
    discardAudioIds: string[],
    textOverrides: { layerId: string; text: string }[],
    recordChoices?: MergeRecordChoice[],
    recipientSource?: string,
  ) => void;
}) {
  const { locale, preview } = props;
  const [recipientSource, setRecipientSource] = useState('');
  const records = preview.recordConflicts ?? [];
  const [recordSelections, setRecordSelections] = useState<MergeRecordSelection[]>([]);
  const recordChoices = records.flatMap((item, index) => {
    const choice = mergeRecordChoice(item, recordSelections[index]);
    return choice ? [choice] : [];
  });
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [discard, setDiscard] = useState<string[]>([]);
  const [seconds, setSeconds] = useState<Record<string, number>>({});
  const playing = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const closed = useRef(false);
  const clips = [...preview.earlier, ...preview.later];
  const fullest = keptOnFullestRow(preview.earlier, preview.later, []);
  const tooMany = fullest > CAP;
  const blocked =
    props.busy ||
    (!props.unknown &&
      (preview.texts?.some((row) => row.draftNeedsReview) ||
        props.stale ||
        (!!preview.recipientConflict && !recipientSource) ||
        recordChoices.length !== records.length ||
        keptOnFullestRow(preview.earlier, preview.later, discard) > CAP));
  const gap = (preview.gapMs / 1000).toFixed(3);
  const batch = (preview.unitIds?.length ?? 2) > 2;
  const clipKey = clips.map((clip) => clip.id).join('\n');
  useEffect(() => {
    closed.current = false;
    let dead = false;
    const urls: string[] = [];
    for (const clip of [...preview.earlier, ...preview.later]) {
      void readClip(props.desktopCall, props.sessionId, clip).then((url) => {
        if (url === null || dead) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        urls.push(url);
        const audio = new Audio(url);
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
          if (dead || !Number.isFinite(audio.duration)) return;
          setSeconds((current) => ({ ...current, [clip.id]: Math.round(audio.duration) }));
        };
      });
    }
    return () => {
      dead = true;
      closed.current = true;
      const current = playing.current;
      playing.current = null;
      current?.audio.pause();
      if (current) URL.revokeObjectURL(current.url);
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [clipKey, preview.earlier, preview.later, props.desktopCall, props.sessionId]);

  const play = (clip: MergeClipView) => {
    void readClip(props.desktopCall, props.sessionId, clip).then((url) => {
      if (url === null || closed.current) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      const previous = playing.current;
      playing.current = null;
      previous?.audio.pause();
      if (previous) URL.revokeObjectURL(previous.url);
      const audio = new Audio(url);
      playing.current = { audio, url };
      const release = () => {
        if (playing.current?.audio === audio) playing.current = null;
        URL.revokeObjectURL(url);
      };
      audio.onended = release;
      void audio.play().catch(release);
    });
  };

  return (
    <ModalPanel
      isOpen
      compact
      hideCloseButton
      className={`desktop-tx-merge desktop-tx-orthography-dialog${batch ? ' desktop-tx-merge--batch' : ''}`}
      bodyClassName="desktop-tx-orthography-form desktop-tx-merge__body"
      headerClassName="desktop-tx-merge__header"
      footerClassName="desktop-tx-merge__footer"
      titleClassName="desktop-tx-merge__title"
      closeLabel={t(locale, 'app.desktopTranscription.cancel')}
      onClose={props.onCancel}
      closeDisabled={(props.busy && !props.allowCancel) || props.unknown}
      title={
        (preview.unitIds?.length ?? 2) > 2
          ? tf(locale, 'app.desktopTranscription.mergeSelectedTitle', {
              count: preview.unitIds!.length,
            })
          : t(locale, 'app.desktopTranscription.mergeTitle')
      }
      footer={
        <>
          <PanelButton
            autoFocus
            disabled={(props.busy && !props.allowCancel) || props.unknown}
            type="button"
            onClick={props.onCancel}
          >
            {t(locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton
            type="button"
            variant="primary"
            disabled={blocked}
            onClick={() => {
              const overrides = Object.entries(texts).map(([layerId, text]) => ({ layerId, text }));
              if (recipientSource)
                props.onConfirm(discard, overrides, recordChoices, recipientSource);
              else if (records.length) props.onConfirm(discard, overrides, recordChoices);
              else props.onConfirm(discard, overrides);
            }}
          >
            {t(
              locale,
              props.unknown
                ? 'app.metadata.check'
                : preview.texts?.some((row) => row.draft !== null)
                  ? 'app.desktopTranscription.mergeDraftConfirm'
                  : 'app.desktopTranscription.mergeConfirm',
            )}
          </PanelButton>
        </>
      }
    >
      {props.unknown ? (
        <p className="panel-feedback panel-feedback--warn" role="alert">
          {t(locale, 'app.desktopTranscription.mergeUnknown')}
        </p>
      ) : props.error ? (
        <p className="panel-feedback panel-feedback--error" role="alert">
          {props.error}
        </p>
      ) : null}
      {(preview.recordCount ?? 0) > 0 && records.length === 0 ? (
        <p>{t(locale, 'app.desktopTranscription.mergeKeepsRecords')}</p>
      ) : null}
      {recordChoices.length !== records.length && (
        <p role="status">{t(locale, 'app.desktopTranscription.mergeResolveRecords')}</p>
      )}
      {preview.recipientConflict && (
        <FormField label={t(locale, 'workspace.annotation.addressee')}>
          <select
            disabled={props.busy || props.unknown}
            value={recipientSource}
            onChange={(e) => setRecipientSource(e.target.value)}
          >
            <option value="" disabled>
              {t(locale, 'app.desktopTranscription.recordChoose')}
            </option>
            {preview.recipientConflict.map((source, index) => (
              <option key={source.unitId} value={source.unitId}>
                {tf(locale, 'app.desktopTranscription.recordSourceValue', {
                  index: index + 1,
                  value: source.audience
                    ? t(
                        locale,
                        source.audience === 'everyone'
                          ? 'app.desktopTranscription.recipientEveryone'
                          : 'app.desktopTranscription.recipientUnknown',
                      )
                    : t(locale, 'workspace.annotation.addressee') +
                      ' (' +
                      source.recipientIds.length +
                      ')',
                })}
              </option>
            ))}
          </select>
        </FormField>
      )}
      <MergeRecordFields
        locale={locale}
        fields={records}
        values={recordSelections}
        setValue={(index, choice) =>
          setRecordSelections((previous) => {
            const next = [...previous];
            next[index] = choice;
            return next;
          })
        }
        layerNames={Object.fromEntries(
          (preview.texts ?? []).map(({ layerId, name }) => [layerId, name]),
        )}
        disabled={props.busy === true || props.unknown === true || props.stale}
      />
      {batch ? <p>{t(locale, 'app.desktopTranscription.mergeSummary')}</p> : null}
      {preview.gapMs > 0 ? <p>{tf(locale, 'app.desktopTranscription.mergeGap', { gap })}</p> : null}
      {preview.droppedTimes?.map((row) => (
        <p key={row.unitId}>
          <span>
            {row.layerName ? layerLabel(row.layerName, locale, '') : row.unitId} ·{' '}
            {row.text ?? row.unitId}
          </span>{' '}
          {tf(locale, 'app.desktopTranscription.mergeDropsTime', {
            start: cue(row.startMs),
            end: cue(row.endMs),
          })}
        </p>
      ))}
      {preview.noteCount > 0 ? (
        <p>{tf(locale, 'app.desktopTranscription.mergeNotes', { notes: preview.noteCount })}</p>
      ) : null}
      {tooMany ? (
        <p>{tf(locale, 'app.desktopTranscription.mergeTooMany', { count: fullest })}</p>
      ) : null}
      {props.stale ? <p>{t(locale, 'app.desktopTranscription.mergeStale')}</p> : null}
      {preview.texts?.map((row) => (
        <section key={row.layerId}>
          {batch ? null : <h3>{layerLabel(row.name, locale, row.layerId)}</h3>}
          <FormField
            label={`${batch ? `${layerLabel(row.name, locale, row.layerId)} · ` : ''}${t(locale, 'app.desktopTranscription.officialText')}`}
          >
            <input readOnly value={row.official} />
          </FormField>
          {row.draft === null ? null : (
            <FormField
              label={`${batch ? `${layerLabel(row.name, locale, row.layerId)} · ` : ''}${t(locale, 'app.desktopTranscription.unsavedDraft')}`}
            >
              <input readOnly value={row.draft} />
            </FormField>
          )}
          <FormField
            label={`${batch ? `${layerLabel(row.name, locale, row.layerId)} · ` : ''}${t(locale, 'app.desktopTranscription.mergeResult')}`}
          >
            <input
              readOnly={props.busy || props.unknown}
              value={texts[row.layerId] ?? row.result}
              onChange={(event) =>
                setTexts((current) => ({ ...current, [row.layerId]: event.target.value }))
              }
            />
          </FormField>
          {row.languageRanges?.length ? (
            <DesktopTextLanguagePreview
              label={t(locale, 'app.desktopTranscription.languagePreview')}
              original={row.result}
              body={texts[row.layerId] ?? row.result}
              ranges={row.languageRanges}
              forms={row.formRanges}
              names={row.languageNames ?? {}}
              defaultId={row.defaultLanguageId ?? ''}
              locale={locale}
            />
          ) : null}
          {row.draftNeedsReview ? (
            <p role="status">{t(locale, 'app.desktopTranscription.languageStale')}</p>
          ) : null}
        </section>
      ))}
      {tooMany ? (
        <>
          <ClipGroup
            disabled={!!(props.busy || props.unknown)}
            locale={locale}
            title={t(locale, 'app.desktopTranscription.mergeEarlier')}
            clips={preview.earlier}
            seconds={seconds}
            discard={discard}
            onToggle={(id) =>
              setDiscard((current) =>
                current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
              )
            }
            onPlay={play}
          />
          <ClipGroup
            disabled={!!(props.busy || props.unknown)}
            locale={locale}
            title={t(locale, 'app.desktopTranscription.mergeLater')}
            clips={preview.later}
            seconds={seconds}
            discard={discard}
            onToggle={(id) =>
              setDiscard((current) =>
                current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
              )
            }
            onPlay={play}
          />
        </>
      ) : null}
    </ModalPanel>
  );
}

function ClipGroup(props: {
  disabled: boolean;
  locale: Locale;
  title: string;
  clips: readonly MergeClipView[];
  seconds: Record<string, number>;
  discard: readonly string[];
  onToggle: (id: string) => void;
  onPlay: (clip: MergeClipView) => void;
}) {
  if (props.clips.length === 0) return null;
  return (
    <div className="desktop-tx-merge__region">
      <p className="desktop-tx-merge__region-title">{props.title}</p>
      {props.clips.map((clip, index) => {
        const shown = props.seconds[clip.id];
        return (
          <label key={clip.id} className="desktop-tx-merge__row">
            <input
              disabled={props.disabled}
              type="checkbox"
              checked={props.discard.includes(clip.id)}
              onChange={() => props.onToggle(clip.id)}
            />
            <span>
              {tf(props.locale, 'app.desktopTranscription.mergeClip', { index: index + 1 })}
            </span>
            {shown === undefined ? null : (
              <span className="desktop-tx-merge__time">
                {tf(props.locale, 'app.desktopTranscription.mergeSeconds', { seconds: shown })}
              </span>
            )}
            <button
              type="button"
              className="timeline-translation-audio-btn"
              aria-label={t(props.locale, 'app.desktopTranscription.mergeListen')}
              onClick={(event) => {
                event.preventDefault();
                props.onPlay(clip);
              }}
            >
              <JieyuIcon name="Play" className={JIEYU_ICON_WAVE} />
            </button>
          </label>
        );
      })}
    </div>
  );
}

function cue(ms: number): string {
  return formatPlaybackTime(ms / 1000);
}

async function readClip(
  desktopCall: (sessionId: string, method: string, args: unknown) => Promise<unknown>,
  sessionId: string,
  clip: MergeClipView,
): Promise<string | null> {
  try {
    const read = (await desktopCall(sessionId, 'recordings.read', {
      unitId: clip.unitId,
      layerId: clip.layerId,
      audioId: clip.id,
    })) as { mimeType?: unknown; bytes?: unknown };
    if (!(read.bytes instanceof Uint8Array) || typeof read.mimeType !== 'string') return null;
    return URL.createObjectURL(new Blob([new Uint8Array(read.bytes)], { type: read.mimeType }));
  } catch {
    return null;
  }
}
