import { useState } from 'react';
import type { TranscriptionSpeakerMenu } from './desktopTranscriptionSpeakerMenuItem';

/** A refresh while a menu is open must not rebind its actions to a newer selection. */
export function useSpeakerMenuSnapshot(menu: object | null, speakers?: TranscriptionSpeakerMenu) {
  const [opened, setOpened] = useState({ menu, speakers });
  if (opened.menu !== menu) {
    setOpened({ menu, speakers });
    return speakers;
  }
  return opened.speakers && { ...opened.speakers, addressee: speakers?.addressee };
}
