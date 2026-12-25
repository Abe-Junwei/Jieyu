import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Locale } from '../i18n';
import { TimelineSegmentPeople, type SegmentPeople } from './TimelineSegmentRecordMarks';

type Props = {
  cardRef: RefObject<HTMLDivElement | null>;
  locale: Locale;
  speaker: string | undefined;
  recipientLabel: string | undefined;
  onOpenRecord: ((anchor?: HTMLElement) => void) | undefined;
  people: SegmentPeople;
  text: string;
};

/** Narrow cards keep their exact time span. The same two actions live in a separate preview. */
export function TimelinePeoplePreview({ cardRef, text, ...roles }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    let timer = 0;
    const cancel = () => window.clearTimeout(timer);
    const enter = () => {
      cancel();
      timer = window.setTimeout(() => show(true), 400);
    };
    const focus = () => {
      cancel();
      show(true);
    };
    const leave = () => {
      cancel();
      timer = window.setTimeout(() => {
        if (
          !panel.current?.matches(':hover, :focus-within') &&
          !card.matches(':focus') &&
          !document.querySelector('.context-menu:not([inert]) .interlocutor-picker')
        )
          show(false);
      }, 150);
    };
    card.addEventListener('pointerenter', enter);
    card.addEventListener('pointerleave', leave);
    card.addEventListener('focus', focus);
    card.addEventListener('blur', leave);
    if (card.matches(':focus')) focus();
    else if (card.matches(':hover')) enter();
    return () => {
      cancel();
      card.removeEventListener('pointerenter', enter);
      card.removeEventListener('pointerleave', leave);
      card.removeEventListener('focus', focus);
      card.removeEventListener('blur', leave);
    };
  }, [cardRef]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const box = panel.current;
    if (!visible || !card || !box) return;
    const position = () => {
      const rect = card.getBoundingClientRect();
      const ruler = card.closest('.desktop-tx-workspace')?.querySelector('.desktop-tx-ruler');
      const top = Math.max(8, (ruler?.getBoundingClientRect().bottom ?? 0) + 4);
      const space = window.innerHeight - rect.bottom - 12;
      const above = rect.top - top - 4;
      const flip = space < box.scrollHeight && above > space;
      box.style.maxHeight = Math.max(0, flip ? above : space) + 'px';
      box.style.top =
        (flip ? rect.top - box.offsetHeight - 4 : Math.max(top, rect.bottom + 4)) + 'px';
      box.style.left =
        Math.max(8, Math.min(rect.left, window.innerWidth - box.offsetWidth - 8)) + 'px';
    };
    const hide = () => show(false);
    const outside = (event: Event) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        box.contains(target) ||
        card.contains(target) ||
        target.closest('.context-menu, .interlocutor-picker')
      )
        return;
      hide();
    };
    const key = (event: KeyboardEvent) => {
      if (
        document.querySelector('.context-menu:not([inert])') ||
        (document.activeElement?.closest('[aria-modal="true"]') &&
          !box.contains(document.activeElement))
      )
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (box.contains(document.activeElement)) card.focus({ preventScroll: true });
        hide();
      }
      if (event.key !== 'Tab') return;
      const buttons = box.querySelectorAll('button');
      if (document.activeElement === card && !event.shiftKey) {
        event.preventDefault();
        buttons[0]?.focus();
      } else if (document.activeElement === buttons[0] && event.shiftKey) {
        event.preventDefault();
        card.focus({ preventScroll: true });
      } else if (document.activeElement === buttons[buttons.length - 1] && !event.shiftKey) {
        card.focus({ preventScroll: true });
        hide();
      }
    };
    const leave = () => {
      if (
        !card.matches(':hover, :focus') &&
        !box.matches(':focus-within') &&
        !document.querySelector('.context-menu:not([inert]) .interlocutor-picker')
      )
        hide();
    };
    position();
    box.addEventListener('pointerleave', leave);
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('focusin', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      box.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [cardRef, visible, text, roles.recipientLabel, roles.speaker]);
  const host = cardRef.current?.closest('.desktop-tx-workspace');
  return (
    visible &&
    host &&
    createPortal(
      <div ref={panel} role="group" className="desktop-tx-text-tip desktop-tx-people-preview">
        <TimelineSegmentPeople {...roles} preview />
        <span dir="auto">{text}</span>
      </div>,
      host,
    )
  );
}
