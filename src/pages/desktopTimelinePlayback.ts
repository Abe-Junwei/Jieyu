import type { RefObject, MouseEvent } from 'react';
import { getTranscriptionPlaybackClockSnapshot } from '../hooks/transcription/transcriptionPlaybackClock';
import { desktopSelectionRange } from './desktopPlaybackPreferences';
import type { TimelineRow, TimelineTarget } from './desktopTimelineNavigation';
import type { useDesktopTranscriptionMediaController } from './useDesktopTranscriptionMediaController';

type Player = ReturnType<typeof useDesktopTranscriptionMediaController>;
export type ReturnToSentence = (time: number) => boolean;

export function playingSentence(
  rows: readonly TimelineRow[],
  preferred: string | undefined,
  time: number,
) {
  const hit = (row: TimelineRow) =>
    row.find(
      (c) =>
        !c.point && c.unit.timed !== false && c.unit.startTime <= time && time < c.unit.endTime,
    );
  const local = rows.find((row) => row[0]?.layerId === preferred);
  if (local) {
    const found = hit(local);
    if (found) return found;
  }
  for (const row of rows) {
    const found = hit(row);
    if (found) return found;
  }
  return undefined;
}

export function focusAudition(
  rows: readonly TimelineRow[],
  card: TimelineTarget,
  ids: readonly string[],
) {
  if (card.point || !ids.includes(card.unitId)) return null;
  const row = rows.find((r) => r[0]?.layerId === card.layerId);
  if (!row) return null;
  return desktopSelectionRange(
    row.map((c) => c.unit),
    ids,
  );
}

export function timelinePlayback(
  player: Player,
  receiver: RefObject<ReturnToSentence | null>,
  paired: boolean,
) {
  const scroll = player.playbackScroll;
  return {
    keys: {
      receiver,
      audition: player.scopedControls ? player.playRange : undefined,
      browse() {
        if (player.isPlaying || player.instanceRef.current?.isPlaying()) scroll.suspend();
        if (player.rangeMode === 'loop') player.finishLoopPass();
      },
    },
    // The return control disappears on activation. Only keyboard activation hands focus on.
    wave: {
      ...player,
      playbackScroll: {
        ...scroll,
        returnToPlayhead(event?: MouseEvent<HTMLElement>) {
          scroll.returnToPlayhead();
          if (event?.detail !== 0 || paired) return;
          if (
            player.rangeMode !== 'loop' &&
            receiver.current?.(getTranscriptionPlaybackClockSnapshot())
          )
            return;
          event.currentTarget
            .closest('.desktop-tx-workspace')
            ?.querySelector<HTMLElement>('.desktop-wave-scroll__trigger')
            ?.focus({ preventScroll: true, focusVisible: true });
        },
      },
    },
  };
}
