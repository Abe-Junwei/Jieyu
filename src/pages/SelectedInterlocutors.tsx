import { useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, type Locale } from '../i18n';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import { InterlocutorPicker } from './InterlocutorPicker';
import { speakerMenuProps, type SpeakerLaneChrome } from './desktopSpeakerLanes';
import { useSpeakerMenuSnapshot } from './useSpeakerMenuSnapshot';
import '../styles/pages/selected-interlocutors.css';

interface Row {
  id: string;
  text?: string;
  startMs: number | null;
  speakerId: string | null;
  recipientIds?: readonly string[];
  audience?: string | null;
  parentUnitId?: string | null;
}
export function audienceNames(
  locale: Locale,
  row: Pick<Row, 'recipientIds' | 'audience' | 'parentUnitId'>,
  name: (id: string) => string,
) {
  const value = row.audience
    ? t(
        locale,
        row.audience === 'everyone'
          ? 'app.desktopTranscription.recipientEveryone'
          : 'app.desktopTranscription.recipientUnknown',
      )
    : (row.recipientIds ?? []).map(name).filter(Boolean).join('、');
  const label = value || t(locale, 'app.interlocutor.none');
  return row.parentUnitId ? tf(locale, 'app.interlocutor.inheritedValue', { name: label }) : label;
}
export function SelectedInterlocutors({
  locale,
  ids,
  chrome,
  layers,
}: {
  locale: Locale;
  ids: readonly string[];
  chrome: SpeakerLaneChrome;
  layers: readonly { id: string; units: readonly Row[] }[];
}) {
  const [anchor, set] = useState<{
    recipient: boolean;
    x: number;
    y: number;
    trigger: HTMLElement;
  } | null>(null);
  const selected = new Set(ids);
  const layer = layers.find((l) => l.units.some((u) => u.id === ids[0]));
  const rows =
    layer?.units.flatMap((row, i) => (selected.has(row.id) ? [{ row, index: i + 1 }] : [])) ?? [];
  const close = () => {
    set(null);
    anchor?.trigger.focus();
  };
  const current =
    layer && rows.length === selected.size && ids[0]
      ? speakerMenuProps(chrome, layers, { unitId: ids[0], unitIds: ids, layerId: layer.id }, close)
          .speakers
      : undefined;
  const speakers = useSpeakerMenuSnapshot(anchor, current);
  if (!current?.recipients?.apply) return null;
  const title = (recipient: boolean) =>
    t(
      locale,
      recipient ? 'workspace.annotation.addressee' : 'app.desktopTranscription.segmentSpeaker',
    );
  return (
    <div className="selected-interlocutors">
      <div className="selected-interlocutor-actions">
        {[false, true].map((recipient) => (
          <PanelButton
            variant="subtle"
            size="compact"
            aria-haspopup="menu"
            aria-expanded={anchor?.recipient === recipient}
            key={title(recipient)}
            onClick={(e) => {
              const trigger = e.currentTarget;
              const rect = trigger.getBoundingClientRect();
              set({ recipient, x: rect.left, y: rect.bottom, trigger });
            }}
          >
            {title(recipient)}
          </PanelButton>
        ))}
      </div>
      {anchor && speakers && (
        <ContextMenu
          appearance="desktop-transcription"
          x={anchor.x}
          y={anchor.y}
          onClose={close}
          items={[
            {
              label: title(anchor.recipient),
              content: () => (
                <InterlocutorPicker
                  {...{ locale, speakers, close }}
                  label={title(anchor.recipient)}
                  recipient={anchor.recipient}
                />
              ),
            },
          ]}
        />
      )}
      {rows.map(({ row, index }) => (
        <div key={row.id} className="selected-interlocutor-row">
          <div>
            {row.startMs === null ? '' : formatPlaybackTime(row.startMs / 1000)}{' '}
            <span>{tf(locale, 'app.interlocutor.row', { index })}</span>
          </div>
          <strong>{row.text}</strong>
          <div>
            {title(false)}　{chrome.nameOf(row.speakerId) || t(locale, 'app.interlocutor.none')}
          </div>
          <div>
            {title(true)}　{audienceNames(locale, row, chrome.nameOf)}
          </div>
        </div>
      ))}
    </div>
  );
}
