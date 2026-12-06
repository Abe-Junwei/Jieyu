import { t, tf, type Locale } from '../i18n';
import { JieyuIcon } from './ui/JieyuIcon';

export function TimelineSegmentPeople({
  locale,
  speaker,
  addressee,
  onOpenRecord,
}: {
  locale: Locale;
  speaker: string | undefined;
  addressee: string | undefined;
  onOpenRecord: (() => void) | undefined;
}) {
  if (!speaker && !addressee) return null;
  const speakerTitle = speaker
    ? tf(locale, 'transcription.timeline.speakerTitle', { name: speaker })
    : undefined;
  const addresseeTitle = `${t(locale, 'workspace.annotation.addressee')} · ${addressee ?? ''}`;
  return (
    <span
      className="timeline-annotation-speaker-name timeline-annotation-people"
      data-testid={speaker ? 'speaker-name' : undefined}
    >
      {speaker && (
        <span
          className="timeline-annotation-speaker-name-text"
          data-person-role="speaker"
          title={speakerTitle}
        >
          <JieyuIcon name="Speech" className="jieyu-icon--segment-person" />
          <span className="timeline-annotation-person-name">{speaker}</span>
        </span>
      )}
      {addressee && (
        <button
          type="button"
          className="timeline-annotation-addressee"
          data-person-role="addressee"
          aria-label={addresseeTitle}
          title={addresseeTitle}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onOpenRecord?.();
          }}
        >
          <JieyuIcon name="UserRound" className="jieyu-icon--segment-person" />
          <span className="timeline-annotation-person-name">{addressee}</span>
        </button>
      )}
    </span>
  );
}

export function TimelineAcceptabilityMark({
  locale,
  mark,
}: {
  locale: Locale;
  mark: 'suspect' | 'ungrammatical' | undefined;
}) {
  if (!mark) return null;
  const label = t(
    locale,
    mark === 'suspect'
      ? 'app.desktopTranscription.recordSuspect'
      : 'workspace.annotation.ungrammatical',
  );
  return (
    <span
      className="timeline-annotation-grammar-mark"
      data-mark={mark === 'suspect' ? '?' : '*'}
      role="img"
      aria-label={label}
      title={label}
    />
  );
}
