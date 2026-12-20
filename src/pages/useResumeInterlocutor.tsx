import { useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { t, type Locale } from '../i18n';
import type {
  RecipientMenu,
  TranscriptionSpeakerMenu,
} from './desktopTranscriptionSpeakerMenuItem';
import { InterlocutorPicker } from './InterlocutorPicker';
import { useSpeakerMenuSnapshot } from './useSpeakerMenuSnapshot';

export type PickerLocation = {
  x: number;
  y: number;
  label: string;
  recipient: boolean;
  query: string;
  personId: string | undefined;
  command?: 'everyone' | 'unknown' | 'clear' | undefined;
};
type Origin = PickerLocation & { id: string; ids: readonly string[]; scope: string };
type Layers = readonly { units: readonly { id: string; speakerId: string | null }[] }[];

export function useResumeInterlocutor(
  scope: string,
  locale: Locale,
  layers: Layers,
  roster: Pick<TranscriptionSpeakerMenu, 'recent' | 'rest'>,
  getMenu: (id: string, ids: readonly string[]) => RecipientMenu,
  status: Pick<RecipientMenu, 'rosterLoading' | 'retryRoster'> = {},
) {
  const [saved, set] = useState<Origin | null>(null);
  const origin = saved?.scope === scope ? saved : null;
  if (saved && !origin) set(null);
  function recipients(id: string, ids: readonly string[]): RecipientMenu {
    return {
      ...getMenu(id, ids),
      ...status,
      resume: (position) => set({ ...position, id, ids, scope }),
    };
  }
  const lookup =
    origin &&
    new Map(layers.flatMap((layer) => layer.units.map((u) => [u.id, u.speakerId] as const)));
  const close = () => set(null);
  const speakers = useSpeakerMenuSnapshot(
    origin,
    origin && lookup && origin.ids.every((id) => lookup.has(id))
      ? {
          ...roster,
          values: origin.ids.map((id) => lookup.get(id) ?? null),
          currentId: lookup.get(origin.id) ?? null,
          recipients: recipients(origin.id, origin.ids),
          onAssign: close,
          onClear: close,
        }
      : undefined,
  );
  return {
    openRole(id: string, anchor?: HTMLElement, recipient = true) {
      const rect = anchor?.getBoundingClientRect();
      set({
        id,
        ids: [id],
        scope,
        label: t(
          locale,
          recipient ? 'workspace.annotation.addressee' : 'app.desktopTranscription.segmentSpeaker',
        ),
        query: '',
        recipient,
        personId: undefined,
        x: rect?.left ?? window.innerWidth / 2,
        y: rect?.bottom ?? window.innerHeight / 2,
      });
    },
    recipients,
    menu:
      origin &&
      speakers?.recipients?.apply &&
      lookup &&
      origin.ids.every((id) => lookup.has(id)) ? (
        <ContextMenu
          appearance="desktop-transcription"
          x={origin.x}
          y={origin.y}
          onClose={close}
          items={[
            {
              label: origin.label,
              content: () => (
                <InterlocutorPicker
                  {...origin}
                  initial={origin}
                  speakers={speakers}
                  locale={locale}
                  close={close}
                />
              ),
            },
          ]}
        />
      ) : null,
  };
}
