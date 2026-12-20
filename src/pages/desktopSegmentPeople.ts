import { featureFlags } from '../ai/config/featureFlags';
import { t } from '../i18n';
import type { TranscriptionMetadataInput } from './desktopTranscriptionMetadataTypes';

export type SegmentIdentityUnit = Pick<
  TranscriptionMetadataInput['layers'][number]['units'][number],
  'id' | 'speakerId' | 'recipientIds' | 'audience' | 'parentUnitId'
>;

export function segmentPeoplePaint(
  input: Pick<TranscriptionMetadataInput, 'locale' | 'roster' | 'showRolePicker'>,
  unit: SegmentIdentityUnit,
  guard: (ids: readonly string[], action: () => void) => void,
) {
  const interactive = featureFlags.desktopInterlocutorsEnabled;
  const target = interactive ? unit.id : (unit.parentUnitId ?? unit.id);
  const openRole = (recipient: boolean) => (anchor?: HTMLElement) =>
    guard([unit.id], () => input.showRolePicker?.(target, anchor, recipient));
  // Only project visible labels. Search-only aliases and the assignment basis stay in the controller.
  const person = (id: string) => {
    const row = input.roster?.find((candidate) => candidate.id === id);
    return row && { name: row.menuName ?? row.name, code: row.code };
  };
  const recipients = unit.audience
    ? []
    : (unit.recipientIds ?? []).map(person).filter((row) => row !== undefined);
  const first = recipients[0]?.name;
  const names =
    interactive && first
      ? first + (recipients.length > 1 ? ' +' + (recipients.length - 1) : '')
      : recipients.map((row) => row.name).join(', ');
  return {
    ...(interactive && (unit.speakerId || first || unit.audience)
      ? {
          people: {
            speaker: unit.speakerId ? person(unit.speakerId) : undefined,
            recipients,
            openSpeaker: openRole(false),
          },
        }
      : {}),
    recipientLabel: unit.audience
      ? t(
          input.locale,
          unit.audience === 'everyone'
            ? 'app.desktopTranscription.recipientEveryone'
            : 'app.desktopTranscription.recipientUnknown',
        )
      : names,
    onOpenRecord: openRole(true),
  };
}
