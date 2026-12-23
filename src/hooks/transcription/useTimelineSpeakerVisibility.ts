import { useRef, useState, useLayoutEffect, type CSSProperties, type RefObject } from 'react';

/** A full speaker name yields to readable body text; hidden names remain in the card tip. */
export function useTimelineSpeakerVisibility(
  cardRef: RefObject<HTMLDivElement | null>,
  speakerName: string | undefined,
  layerStyle: CSSProperties | undefined,
  editing: boolean,
  textFlow?: 'wrap',
  recipientLabel?: string,
) {
  const [preview, setPreview] = useState(false);
  const measured = useRef(false);
  useLayoutEffect(() => {
    const publish = (next: boolean) => {
      if (measured.current === next) return;
      measured.current = next;
      setPreview(next);
    };
    const card = cardRef.current;
    const speaker = card?.querySelector<HTMLElement>('.timeline-annotation-speaker-name');
    if (!card || !speaker || textFlow === 'wrap' || !card.closest('.desktop-tx-lane')) {
      publish(false);
      return;
    }
    const measure = () => {
      const body = card.querySelector<HTMLElement>(
        '.timeline-annotation-text, .timeline-annotation-input',
      );
      if (!body) return;
      const label = speaker.querySelector<HTMLElement>('.timeline-annotation-speaker-name-text');
      const textStyle = getComputedStyle(body);
      const speakerStyle = getComputedStyle(speaker);
      const number = (value: string) => parseFloat(value) || 0;
      // The grid's intrinsic width is the larger of the two role buttons.
      const interactive = speaker.matches('[data-interactive]');
      const nameWidth = interactive
        ? speaker.scrollWidth
        : (label?.scrollWidth ?? 0) +
          number(speakerStyle.paddingInlineStart) +
          number(speakerStyle.paddingInlineEnd);
      const time = card.querySelector<HTMLElement>('.desktop-tx-retained-time-slot');
      const needed =
        nameWidth +
        number(speakerStyle.marginInlineStart) +
        number(textStyle.paddingInlineStart) +
        number(textStyle.paddingInlineEnd) +
        number(textStyle.fontSize) * 2 +
        (time?.offsetWidth ?? 0);
      const hidden =
        needed > card.clientWidth || (interactive && speaker.scrollHeight > card.clientHeight);
      publish(interactive && hidden);
      const value = String(hidden);
      if (card.dataset.speakerHidden !== value) card.dataset.speakerHidden = value;
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(card);
    observer?.observe(speaker);
    document.fonts?.addEventListener('loadingdone', measure);
    return () => {
      observer?.disconnect();
      document.fonts?.removeEventListener('loadingdone', measure);
      delete card.dataset.speakerHidden;
    };
  }, [cardRef, speakerName, layerStyle, editing, textFlow, recipientLabel]);
  return preview;
}
