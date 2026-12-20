import { useLayoutEffect, useRef } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, type Locale } from '../i18n';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import type { ConflictRow } from './InterlocutorConflictDialog';

import type { AssignmentInput } from './desktopRecipients';
import '../styles/pages/selected-interlocutors.css';
type Props = {
  input: AssignmentInput;
  locale: Locale;
  current: number;
  rows: ConflictRow[];
  close: () => void;
  locate: (index: number) => void;
  review: (index: number) => void;
};
export function InterlocutorConflictPanel({
  locale,
  current,
  rows,
  close,
  locate,
  review,
  input,
}: Props) {
  const activeButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeButton.current?.focus({ preventScroll: true });
    activeButton.current?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);
  const next = rows.findIndex((row, index) => index > current && !row.resolved);
  const units = new Map(
    input.layers.flatMap((layer) => layer.units.map((unit) => [unit.id, unit] as const)),
  );
  const names = new Map(input.speakers.map((person) => [person.id, person.name]));
  const title = t(locale, 'app.interlocutor.conflicts');
  return (
    <section
      className="interlocutor-conflict selected-interlocutors"
      aria-label={title}
      lang={locale}
    >
      <div className="conflict-heading">
        <strong>{title}</strong>
        <span role="status">
          {tf(locale, 'app.interlocutor.progress', {
            count: rows.filter((item) => item.resolved).length,
            total: rows.length,
          })}
        </span>
      </div>
      <div className="selected-interlocutor-actions">
        <PanelButton
          variant="subtle"
          size="compact"
          icon="ArrowUp"
          disabled={current === 0}
          onClick={() => locate(current - 1)}
        >
          {t(locale, 'app.interlocutor.previous')}
        </PanelButton>
        <PanelButton
          variant="subtle"
          size="compact"
          icon="ArrowDown"
          disabled={next < 0}
          onClick={() => locate(next)}
        >
          {t(locale, 'app.interlocutor.next')}
        </PanelButton>
      </div>
      {rows.map((item, index) => {
        const unit = units.get(item.id);
        const text = unit && 'text' in unit && typeof unit.text === 'string' ? unit.text : '';
        const none = t(locale, 'app.interlocutor.none');
        return (
          <div
            className="selected-interlocutor-row"
            key={item.id}
            data-current={index === current}
            onClick={() => {
              if (index === current) activeButton.current?.focus({ preventScroll: true });
              locate(index);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (!item.resolved) review(index);
            }}
          >
            <div className="conflict-row-heading">
              <PanelButton
                ref={index === current ? activeButton : null}
                variant="ghost"
                size="compact"
                aria-current={index === current}
              >
                {tf(locale, 'app.interlocutor.row', { index: item.index })}
              </PanelButton>
              {item.timed && (
                <span className="conflict-time">{formatPlaybackTime(item.startTime)}</span>
              )}
              <span data-resolved={!!item.resolved}>
                {t(locale, item.resolved ? 'app.interlocutor.done' : 'app.interlocutor.pending')}
              </span>
            </div>
            {text.trim() ? (
              <div className="conflict-text">{text}</div>
            ) : (
              <div className="conflict-empty">{t(locale, 'app.interlocutor.noTranscript')}</div>
            )}
            <dl className="conflict-roles">
              <dt>{t(locale, 'app.desktopTranscription.segmentSpeaker')}</dt>
              <dd>{(unit?.speakerId && names.get(unit.speakerId)) || none}</dd>
              <dt>{t(locale, 'workspace.annotation.addressee')}</dt>
              <dd>
                {unit?.audience
                  ? t(
                      locale,
                      unit.audience === 'everyone'
                        ? 'app.desktopTranscription.recipientEveryone'
                        : 'app.desktopTranscription.recipientUnknown',
                    )
                  : unit?.recipientIds
                      ?.map((id) => names.get(id))
                      .filter(Boolean)
                      .join(locale === 'zh-CN' ? '、' : ', ') || none}
              </dd>
            </dl>
          </div>
        );
      })}

      <div className="selected-interlocutor-actions">
        {!rows[current]?.resolved && (
          <PanelButton variant="subtle" size="compact" onClick={() => review(current)}>
            {t(locale, 'app.interlocutor.review')}
          </PanelButton>
        )}
        <PanelButton variant="subtle" size="compact" icon="Undo2" onClick={close}>
          {t(locale, 'app.interlocutor.restore')}
        </PanelButton>
      </div>
    </section>
  );
}
