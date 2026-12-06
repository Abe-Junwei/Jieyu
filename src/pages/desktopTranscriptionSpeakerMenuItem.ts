import { featureFlags } from '../ai/config/featureFlags';
import type { ContextMenuItem } from '../components/ContextMenu';
import { t, tf, type Locale } from '../i18n';

export interface TranscriptionSpeakerMenu {
  recent: readonly { id: string; name: string }[];
  rest: readonly { id: string; name: string }[];
  currentId: string | null;
  values?: readonly (string | null)[];
  owningSegment?: boolean;
  addressee?: TranscriptionAddresseeMenu | undefined;
  disabledReason?: string | undefined;
  onAssign: (speakerId: string) => void;
  onCreate?: () => void;
  onClear: () => void;
}

export interface TranscriptionAddresseeMenu {
  value?: string | undefined;
  assign: (name: string) => void;
  enterText: () => void;
  clear: () => void;
}

export function transcriptionSpeakerMenuItem(
  locale: Locale,
  speakers: TranscriptionSpeakerMenu,
): ContextMenuItem {
  const values = speakers.values ?? [speakers.currentId];
  const common = values.every((value) => value === values[0]) ? values[0] : undefined;
  const roster = [...speakers.recent, ...speakers.rest];
  const assignments: ContextMenuItem[] = roster.map((speaker) => ({
    id: speaker.id,
    label:
      speaker.id === common
        ? tf(locale, 'app.desktopTranscription.speakerCurrent', { name: speaker.name })
        : speaker.name,
    onClick: () => speakers.onAssign(speaker.id),
  }));
  if (common === undefined)
    assignments.unshift({
      label: t(locale, 'app.desktopTranscription.menuSpeakerMixed'),
      variant: 'category',
      disabled: true,
    });
  if (speakers.onCreate)
    assignments.push({
      label: t(locale, 'app.desktopTranscription.createAndAssign'),
      onClick: speakers.onCreate,
      separatorBefore: assignments.length > 0,
    });
  const clearSpeaker: ContextMenuItem = {
    label: t(locale, 'app.desktopTranscription.speakerClear'),
    disabled: !values.some((value) => value !== null),
    disabledReason: values.some((value) => value !== null)
      ? undefined
      : t(locale, 'app.desktopTranscription.menuNothingToClear'),
    onClick: speakers.onClear,
  };
  if (featureFlags.desktopLayerRecordsEnabled) {
    const { addressee } = speakers;
    const assign = t(locale, 'app.desktopTranscription.assignInterlocutor');
    return {
      label: t(locale, 'app.desktopTranscription.interlocutor'),
      disabled: !!speakers.disabledReason,
      disabledReason: speakers.disabledReason,
      separatorBefore: true,
      children: [
        {
          label: t(locale, 'app.desktopTranscription.segmentSpeaker'),
          children: [
            { label: assign, disabled: assignments.length === 0, children: assignments },
            clearSpeaker,
          ],
        },
        {
          label: t(locale, 'workspace.annotation.addressee'),
          disabled: !addressee,
          ...(addressee && {
            children: [
              {
                label: assign,
                children: [
                  ...roster.map(({ id, name }) => ({
                    id,
                    label: name,
                    onClick: () => addressee.assign(name),
                  })),
                  {
                    label: t(locale, 'app.desktopTranscription.addresseeFreeText'),
                    onClick: addressee.enterText,
                    separatorBefore: roster.length > 0,
                  },
                ],
              },
              {
                label: t(locale, 'app.desktopTranscription.speakerClear'),
                disabled: !addressee.value,
                onClick: addressee.clear,
              },
            ],
          }),
        },
      ],
    };
  }
  return {
    label: t(
      locale,
      speakers.owningSegment
        ? 'app.desktopTranscription.menuSegmentSpeakers'
        : 'app.desktopTranscription.contextSpeakers',
    ),
    disabled: !!speakers.disabledReason,
    disabledReason: speakers.disabledReason,
    children: [...assignments, clearSpeaker],
    separatorBefore: true,
  };
}
