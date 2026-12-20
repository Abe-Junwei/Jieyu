import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, type Locale } from '../i18n';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import type { ConflictRow } from './InterlocutorConflictDialog';

import type { AssignmentInput } from './desktopRecipients';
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
  const next = rows.findIndex((row, index) => index > current && !row.resolved);
  const units = new Map(
    input.layers.flatMap((layer) => layer.units.map((unit) => [unit.id, unit] as const)),
  );
  const names = new Map(input.speakers.map((person) => [person.id, person.name]));
  const title = t(locale, 'app.interlocutor.conflicts');
  return (
    <section className="interlocutor-conflict selected-interlocutors" aria-label={title}>
      <div className="selected-interlocutor-actions">
        <strong>{title}</strong>
        <span>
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
          <div className="selected-interlocutor-row" key={item.id}>
            <div>
              {item.timed && formatPlaybackTime(item.startTime)}
              <span>
                {t(locale, item.resolved ? 'app.interlocutor.done' : 'app.interlocutor.pending')}
              </span>
            </div>
            <PanelButton
              variant="subtle"
              size="compact"
              aria-current={index === current}
              aria-pressed={index === current}
              onClick={() => locate(index)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (!item.resolved) review(index);
              }}
            >
              {tf(locale, 'app.interlocutor.row', { index: item.index })}
            </PanelButton>
            {text && <strong>{text}</strong>}
            <div>
              {t(locale, 'app.desktopTranscription.segmentSpeaker')}
              {'　'}
              {(unit?.speakerId && names.get(unit.speakerId)) || none}
            </div>
            <div>
              {t(locale, 'workspace.annotation.addressee')}
              {'　'}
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
            </div>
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
