import { useEffect, type MutableRefObject } from 'react';
import { t } from '../i18n';
import type { MergePreviewView } from './DesktopTranscriptionMergeDialog';
import {
  mergeOffer,
  type MergeControllerInput,
  type MergeOffer,
} from './desktopTranscriptionMerge';
import { viewFailure } from './desktopTranscriptionViewHost';

/** Reload an open merge preview when the underlying text changes. */
export function useDesktopMergeStalePreview(input: {
  offer: MergeOffer | null;
  stale: boolean;
  seenKeep: string | undefined;
  seenRemove: string | undefined;
  showToast: (message: string, tone: 'error') => void;
  live: MutableRefObject<MergeControllerInput>;
  setOffer: (offer: MergeOffer) => void;
}) {
  const { offer, stale, seenKeep, seenRemove, showToast, live, setOffer } = input;
  useEffect(() => {
    if (!stale || offer === null || seenKeep === undefined || seenRemove === undefined) return;
    const current = live.current;
    const desktopCall = current.desktopCall;
    if (current.sessionId === null || desktopCall === undefined) return;
    let dead = false;
    void current
      .prepareText()
      .then((saved) => {
        if (!saved) throw new Error('text save incomplete');
        if (dead) return null;
        return desktopCall(current.sessionId!, 'units.mergePreview', {
          keepId: offer.preview.keepId,
          removeId: offer.preview.removeId,
          ...(offer.preview.unitIds === undefined ? {} : { unitIds: offer.preview.unitIds }),
        });
      })
      .then((value) => {
        if (dead) return;
        setOffer(mergeOffer(value as MergePreviewView, live.current));
      })
      .catch((error) => {
        if (!dead)
          showToast(
            viewFailure(error, t(current.locale, 'app.desktopTranscription.mergeFailed')),
            'error',
          );
      });
    return () => {
      dead = true;
    };
  }, [stale, seenKeep, seenRemove, offer, showToast, live, setOffer]);
}
