import { createElement } from 'react';
import { InterlocutorPicker } from './InterlocutorPicker';
import type { AssignmentChange, AssignmentUnit } from '../desktop/speakerAssignmentBasis';
import { featureFlags } from '../ai/config/featureFlags';
import type { ContextMenuItem } from '../components/ContextMenu';
import { t, tf, type Locale } from '../i18n';

export interface TranscriptionSpeakerMenu {
  recent: readonly { id: string; name: string; code?: string; searchName?: string }[];
  rest: readonly { id: string; name: string; code?: string; searchName?: string }[];
  currentId: string | null;
  values?: readonly (string | null)[];
  owningSegment?: boolean;
  recipients?: RecipientMenu | undefined;
  disabledReason?: string | undefined;
  onAssign: (speakerId: string) => void;
  onCreate?: () => void;
  onClear: () => void;
}

export interface RecipientMenu {
  rosterLoading?: boolean;
  retryRoster?: () => void;
  inherited?: boolean;
  ranges?: Record<'everyone' | 'unknown', number>;
  apply?: (
    change: AssignmentChange | null,
    resume?: () => void,
    dismiss?: () => void,
  ) => Promise<boolean | AssignmentUnit[]>;
  reflects?: (written: readonly AssignmentUnit[]) => boolean;
  resume?: (position: import('./useResumeInterlocutor').PickerLocation) => void;
  counts: Map<string, number>;
  total: number;
  current: 'everyone' | 'unknown' | null;
  active: boolean;
  toggle: (id: string) => void;
  scope: (kind: 'everyone' | 'unknown' | null) => void;
}

export function recipientItems(
  locale: Locale,
  menu: RecipientMenu,
  roster: readonly { id: string; name: string; code?: string }[],
): ContextMenuItem[] {
  const rows: ContextMenuItem[] = roster.map(({ id, name }) => {
    const count = menu.counts.get(id) ?? 0;
    return {
      id,
      label: name,
      selectionVariant: 'check',
      multiSelect: true,
      selectionState: count === menu.total ? 'selected' : count > 0 ? 'mixed' : 'unselected',
      ...(count > 0 && count !== menu.total
        ? {
            meta:
              t(locale, 'app.desktopTranscription.recipientMixed') +
              ' ' +
              count +
              ' / ' +
              menu.total,
          }
        : {}),
      onClick: () => menu.toggle(id),
    };
  });
  for (const kind of ['everyone', 'unknown'] as const)
    rows.push({
      label: t(
        locale,
        kind === 'everyone'
          ? 'app.desktopTranscription.recipientEveryone'
          : 'app.desktopTranscription.recipientUnknown',
      ),
      separatorBefore: kind === 'everyone' && roster.length > 0,
      selectionState: menu.current === kind ? 'selected' : 'unselected',
      onClick: () => menu.scope(kind),
    });
  return rows;
}

export function transcriptionSpeakerMenuItem(
  locale: Locale,
  speakers: TranscriptionSpeakerMenu,
): ContextMenuItem {
  if (featureFlags.desktopInterlocutorsEnabled && speakers.recipients?.apply) {
    const section = (recipient: boolean): ContextMenuItem => {
      const label = t(
        locale,
        recipient ? 'workspace.annotation.addressee' : 'app.desktopTranscription.segmentSpeaker',
      );
      return {
        label,
        children: [
          {
            label,
            id: recipient ? 'recipient' : 'speaker',
            content: (close) =>
              createElement(InterlocutorPicker, { recipient, locale, label, close, speakers }),
          },
        ],
      };
    };
    return {
      label: t(locale, 'app.desktopTranscription.interlocutor'),
      separatorBefore: true,
      disabled: !!speakers.disabledReason,
      disabledReason: speakers.disabledReason,
      children: [section(false), section(true)],
    };
  }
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
    const { recipients } = speakers;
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
          disabled: !recipients,
          ...(recipients && {
            children: [
              {
                label: assign,
                children: recipientItems(locale, recipients, roster),
              },
              {
                label: t(locale, 'app.desktopTranscription.speakerClear'),
                disabled: !recipients.active,
                onClick: () => recipients.scope(null),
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
