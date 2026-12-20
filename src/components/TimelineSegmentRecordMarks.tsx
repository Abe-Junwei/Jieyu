import type { ButtonHTMLAttributes } from 'react';
import { t, tf, type Locale } from '../i18n';
import { IconTipTrigger } from './ui/IconTip';
import { JieyuIcon } from './ui/JieyuIcon';

type Person = { name: string; code: string | undefined };
export type SegmentPeople = {
  speaker: Person | undefined;
  recipients: Person[];
  openSpeaker: (anchor?: HTMLElement) => void;
};

export function peopleSummary(
  locale: Locale,
  speaker: string | undefined,
  recipient: string | undefined,
  people: SegmentPeople | undefined,
) {
  const list = (rows: Person[], fallback: string) =>
    rows.length
      ? rows
          .map(({ name, code }) => (code && code !== name ? name + ' · ' + code : name))
          .join(', ')
      : fallback;
  return [
    speaker &&
      (people
        ? t(locale, 'app.desktopTranscription.segmentSpeaker') +
          ' · ' +
          list(people.speaker ? [people.speaker] : [], speaker)
        : speaker),
    recipient &&
      people &&
      t(locale, 'workspace.annotation.addressee') + ' · ' + list(people.recipients, recipient),
  ]
    .filter(Boolean)
    .join('\n');
}

export function TimelineSegmentPeople({
  locale,
  speaker,
  recipientLabel,
  onOpenRecord,
  people,
  preview = false,
}: {
  preview?: boolean;
  locale: Locale;
  speaker: string | undefined;
  recipientLabel: string | undefined;
  onOpenRecord: ((anchor?: HTMLElement) => void) | undefined;
  people?: SegmentPeople | undefined;
}) {
  if (!speaker && !recipientLabel) return null;
  function badge(recipient: boolean, label: string) {
    const role = t(
      locale,
      recipient ? 'workspace.annotation.addressee' : 'app.desktopTranscription.segmentSpeaker',
    );
    const names = recipient ? people?.recipients : people?.speaker ? [people.speaker] : [];
    const title =
      peopleSummary(locale, recipient ? undefined : label, recipient ? label : undefined, people) ||
      role + ' · ' + label;
    const single = preview && names?.length === 1 ? names[0] : undefined;
    const display = single?.name ?? label;
    const content = (
      <>
        <JieyuIcon
          name={recipient ? 'UserRound' : 'Speech'}
          className="jieyu-icon--segment-person"
        />
        <span className="timeline-annotation-person-name">
          {display}
          {single?.code && single.code !== display && <span> · {single.code}</span>}
        </span>
      </>
    );
    if (!recipient && !people)
      return (
        <span
          className="timeline-annotation-speaker-name-text"
          data-person-role="speaker"
          title={tf(locale, 'transcription.timeline.speakerTitle', { name: label })}
        >
          {content}
        </span>
      );
    const props: ButtonHTMLAttributes<HTMLButtonElement> = {
      type: 'button',
      'aria-label': title,
      'aria-haspopup': people ? 'menu' : undefined,
      title: people ? '' : title,
      onPointerDown: (event) => event.stopPropagation(),
      onDoubleClick: (event) => event.stopPropagation(),
      onFocus: (event) => event.stopPropagation(),
      onKeyDown: (event) => {
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      },
      onClick: (event) => {
        event.stopPropagation();
        (recipient ? onOpenRecord : people?.openSpeaker)?.(event.currentTarget);
      },
    };
    const button = recipient ? (
      <button {...props} data-person-role="addressee" className="timeline-annotation-addressee">
        {content}
      </button>
    ) : (
      <button
        {...props}
        data-person-role="speaker"
        className="timeline-annotation-speaker-name-text"
      >
        {content}
      </button>
    );
    if (preview)
      return (
        <>
          {button}
          {names && names.length > 1 && <span className="desktop-tx-preview-names">{title}</span>}
        </>
      );
    if (!people) return button;
    return (
      <IconTipTrigger
        preferBelow
        tipClassName="desktop-tx-text-tip desktop-tx-person-tip"
        label={
          <>
            <strong>{role}</strong>
            {names?.length ? (
              names.map(({ name, code }, index) => (
                <span className="desktop-tx-person-row" key={code ?? index}>
                  <bdi>{name}</bdi>
                  {code && code !== name && <span>{code}</span>}
                </span>
              ))
            ) : (
              <span>{label}</span>
            )}
          </>
        }
      >
        {button}
      </IconTipTrigger>
    );
  }
  return (
    <span
      className="timeline-annotation-speaker-name timeline-annotation-people"
      data-testid={speaker && !preview ? 'speaker-name' : undefined}
      data-interactive={people ? 'true' : undefined}
    >
      {speaker && badge(false, speaker)}
      {recipientLabel && badge(true, recipientLabel)}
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
