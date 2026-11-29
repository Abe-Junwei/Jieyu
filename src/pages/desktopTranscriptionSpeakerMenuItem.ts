import type { ContextMenuItem } from '../components/ContextMenu';
import { t, tf, type Locale } from '../i18n';

export interface TranscriptionSpeakerMenu {
  recent: readonly { id: string; name: string }[];
  rest: readonly { id: string; name: string }[];
  currentId: string | null;
  values?: readonly (string | null)[];
  owningSegment?: boolean;
  disabledReason?: string | undefined;
  onAssign: (speakerId: string) => void;
  onCreate?: () => void;
  onClear: () => void;
}

export function transcriptionSpeakerMenuItem(
  locale: Locale,
  speakers: TranscriptionSpeakerMenu,
): ContextMenuItem {
  const values = speakers.values ?? [speakers.currentId];
  const common = values.every((value) => value === values[0]) ? values[0] : undefined;
  const children: ContextMenuItem[] = [...speakers.recent, ...speakers.rest].map((speaker) => ({
    id: speaker.id,
    label:
      speaker.id === common
        ? tf(locale, 'app.desktopTranscription.speakerCurrent', { name: speaker.name })
        : speaker.name,
    onClick: () => speakers.onAssign(speaker.id),
  }));
  if (common === undefined)
    children.unshift({
      label: t(locale, 'app.desktopTranscription.menuSpeakerMixed'),
      variant: 'category',
      disabled: true,
    });
  if (speakers.onCreate)
    children.push({
      label: t(locale, 'app.desktopTranscription.createAndAssign'),
      onClick: speakers.onCreate,
      separatorBefore: children.length > 0,
    });
  children.push({
    label: t(locale, 'app.desktopTranscription.speakerClear'),
    disabled: !values.some((value) => value !== null),
    disabledReason: values.some((value) => value !== null)
      ? undefined
      : t(locale, 'app.desktopTranscription.menuNothingToClear'),
    onClick: speakers.onClear,
  });
  return {
    label: t(
      locale,
      speakers.owningSegment
        ? 'app.desktopTranscription.menuSegmentSpeakers'
        : 'app.desktopTranscription.contextSpeakers',
    ),
    disabled: !!speakers.disabledReason,
    disabledReason: speakers.disabledReason,
    children,
    separatorBefore: true,
  };
}
