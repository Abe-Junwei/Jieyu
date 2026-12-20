import { t, tf, type Locale } from '../i18n';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';

export type ConflictRow = {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  timed: boolean;
  previousId: string | null;
  afterIds: string[];
  resolved?: boolean;
};
export type ConflictScreen = {
  speaker: boolean;
  personId: string | null;
  rows: ConflictRow[];
  total: number;

  status?: 'unknown' | 'failed' | 'waiting' | 'refresh' | undefined;
  reason?: string | undefined;
};
type Props = {
  locale: Locale;
  screen: ConflictScreen;
  people: readonly { id: string; name?: string }[];
  close: () => void;
  submit: () => void;
  locate: (index: number) => void;
};
export function InterlocutorConflictDialog({
  locale,
  screen,
  people,
  close,
  submit,
  locate,
}: Props) {
  const { speaker, personId, rows, total, status, reason } = screen;
  // Freeze the proposed IDs, but project names from the current permission-filtered roster.
  const labels = new Map(people.map((person) => [person.id, person.name]));
  const label = (id: string) => labels.get(id) ?? '';
  const name = personId ? label(personId) : '';
  const row = rows[0];
  const previous = row?.previousId ? label(row.previousId) : '';
  const after = row?.afterIds.map(label) ?? [];
  const unavailable =
    !!row && (!name || (!!row.previousId && !previous) || after.some((value) => !value));
  const canCheck = status === 'unknown' || status === 'refresh';
  const busy = status === 'waiting';
  const blocked = busy || status === 'unknown';

  const batch = total > 1 && !!row;
  const title = unavailable
    ? t(locale, 'app.desktopTranscription.interlocutor')
    : batch
      ? t(locale, 'app.interlocutor.unchanged')
      : row
        ? tf(locale, speaker ? 'app.interlocutor.toSpeaker' : 'app.interlocutor.toRecipient', {
            name,
          })
        : t(locale, 'app.desktopTranscription.interlocutor');
  const cancel = batch ? 'app.interlocutor.back' : 'app.desktopTranscription.cancel';
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      compact
      className="interlocutor-conflict-dialog"
      title={
        status === 'failed'
          ? t(locale, 'app.interlocutor.failureTitle')
          : status === 'unknown'
            ? t(locale, 'app.interlocutor.checkTitle')
            : title
      }
      onClose={() => {
        if (!blocked) close();
      }}
      bodyClassName="desktop-tx-orthography-form"
      footer={
        <>
          <PanelButton disabled={blocked} onClick={close}>
            {t(locale, cancel)}
          </PanelButton>
          {batch ? (
            <PanelButton variant="primary" disabled={unavailable} onClick={() => locate(0)}>
              {t(locale, 'app.interlocutor.locate')}
            </PanelButton>
          ) : (
            <PanelButton
              variant="primary"
              disabled={busy || !!row?.resolved || (unavailable && !canCheck)}
              onClick={submit}
            >
              {t(
                locale,
                status === 'unknown'
                  ? 'app.metadata.check'
                  : status === 'failed' || status === 'refresh'
                    ? 'app.interlocutor.retry'
                    : 'app.interlocutor.confirm',
              )}
            </PanelButton>
          )}
        </>
      }
    >
      {unavailable ? (
        <p role="status">{t(locale, 'app.desktopTranscription.speakerAssignmentStale')}</p>
      ) : batch ? (
        <div>
          <p>
            {tf(
              locale,
              speaker ? 'app.interlocutor.batchSpeaker' : 'app.interlocutor.batchRecipient',
              { name, total, count: rows.length },
            )}
          </p>
          <p>{t(locale, 'app.interlocutor.advice')}</p>
        </div>
      ) : (
        <>
          {row && !row.resolved && (
            <div>
              <p>
                {tf(
                  locale,
                  !speaker
                    ? 'app.interlocutor.remove'
                    : row.previousId
                      ? 'app.interlocutor.replace'
                      : 'app.interlocutor.assign',
                  { name, previous },
                )}
              </p>
              <p className="conflict-after">
                {tf(locale, 'app.interlocutor.after', {
                  names:
                    after.join(locale === 'zh-CN' ? '、' : ', ') ||
                    t(locale, 'app.interlocutor.none'),
                })}
              </p>
            </div>
          )}
          {status && <p role="status">{reason ?? t(locale, `app.interlocutor.${status}`)}</p>}
        </>
      )}
    </ModalPanel>
  );
}
