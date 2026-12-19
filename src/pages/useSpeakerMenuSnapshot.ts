import { useLayoutEffect, useRef, useState } from 'react';
import type { TranscriptionSpeakerMenu } from './desktopTranscriptionSpeakerMenuItem';

type Snapshot = { menu: object | null; speakers: TranscriptionSpeakerMenu | undefined };
/** Freeze actions when the first roster is ready. Advance only after the committed tree appears in the rendered model. */
export function useSpeakerMenuSnapshot(menu: object | null, speakers?: TranscriptionSpeakerMenu) {
  const [opened, setOpened] = useState({ menu, speakers });
  const latest = useRef<Snapshot | null>(null);
  const pending = useRef<((value: Snapshot | null) => void) | null>(null);
  useLayoutEffect(() => {
    latest.current = { menu, speakers };
    pending.current?.(latest.current);
  });
  useLayoutEffect(
    () => () => {
      latest.current = null;
      pending.current?.(null);
    },
    [menu],
  );
  const firstReady =
    (!opened.speakers || opened.speakers.recipients?.rosterLoading) &&
    speakers?.recipients?.apply &&
    !speakers.recipients.rosterLoading;
  if (opened.menu !== menu || firstReady) {
    setOpened({ menu, speakers });
    return speakers;
  }
  const submit = opened.speakers?.recipients?.apply;
  if (!submit || !speakers?.recipients) return opened.speakers;
  return {
    ...speakers,
    recipients: {
      ...speakers.recipients,
      apply: async (...args: Parameters<typeof submit>) => {
        const written = await submit(...args);
        if (!written) return false;
        if (Array.isArray(written) && !written.length) return true;
        return new Promise<boolean>((resolve) => {
          const finish = (ok: boolean) => {
            clearTimeout(timeout);
            pending.current = null;
            resolve(ok);
          };
          const timeout = setTimeout(() => {
            if (latest.current?.menu === menu) args[2]?.();
            finish(false);
          }, 5000);
          pending.current = (current) => {
            if (current?.menu !== menu || !current.speakers) return finish(false);
            if (current.speakers.recipients?.rosterLoading) return;
            if (Array.isArray(written) && !current.speakers.recipients?.reflects?.(written)) return;
            setOpened(current);
            finish(true);
          };
          pending.current(latest.current);
        });
      },
    },
  };
}
