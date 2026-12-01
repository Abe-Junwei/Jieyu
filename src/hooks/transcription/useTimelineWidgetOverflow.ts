import { useLayoutEffect, useRef } from 'react';

/** Keep existing critical controls above lane clipping; no new commands or menus. */
export function useTimelineWidgetOverflow(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!enabled || !card?.closest('.desktop-tx-lane')) return;
    const originals = new Map<HTMLElement, string | null>();
    let pressed = false;
    let altDown = false;
    const restore = (node: HTMLElement) => {
      if (!originals.has(node)) return;
      if (node.matches(':popover-open')) node.hidePopover();
      node.removeAttribute('popover');
      const style = originals.get(node);
      if (style === null || style === undefined) node.removeAttribute('style');
      else node.setAttribute('style', style);
      originals.delete(node);
    };
    const update = () => {
      for (const node of originals.keys()) if (!card.contains(node)) restore(node);
      // Native popovers sit in the top layer above dialogs/menus; yield while those are open.
      // Also yield for the whole Alt press so Alt-drag create hits the track, not a widget.
      if (
        altDown ||
        document.querySelector(
          '.context-menu, .dialog-shell, [role="dialog"], [role="menu"].context-menu',
        )
      ) {
        for (const node of [...originals.keys()]) restore(node);
        return;
      }
      const box = card.getBoundingClientRect();
      const selected =
        pressed ||
        card.querySelector('.oral-clip-more[aria-expanded="true"]') !== null ||
        card.matches('.timeline-annotation-selected, .timeline-annotation-active, :focus-within');
      const controls = card.querySelectorAll<HTMLElement>(
        '.oral-clip-bar, button.timeline-annotation-overlap-cycle-badge, .timeline-annotation-overlap-controls',
      );
      let row = 0;
      for (const node of controls) {
        if (typeof node.showPopover !== 'function') continue;
        const audio = node.closest<HTMLElement>('.timeline-translation-audio-controls');
        if (!audio && card.dataset.overlapBack === 'true') {
          restore(node);
          continue;
        }
        const recording =
          audio?.matches(
            '.timeline-translation-audio-controls-recording, .timeline-translation-audio-controls-arming, .timeline-translation-audio-controls-failed',
          ) ?? false;
        const narrow = audio
          ? audio.clientWidth <
            (audio.classList.contains('timeline-translation-audio-controls-failed') ? 176 : 112)
          : box.width < 160;
        if (!(selected || recording) || !(narrow || box.height < 32)) {
          restore(node);
          continue;
        }
        if (!originals.has(node)) originals.set(node, node.getAttribute('style'));
        node.setAttribute('popover', 'manual');
        if (!node.matches(':popover-open')) node.showPopover();
        const rect = node.getBoundingClientRect();
        const left = box.right + 4 + rect.width <= window.innerWidth - 8 ? box.right + 4 : box.left;
        node.style.left = `${Math.max(8, Math.min(left, window.innerWidth - rect.width - 8))}px`;
        node.style.top = `${Math.max(8, Math.min(box.top + row * (rect.height + 4), window.innerHeight - rect.height - 8))}px`;
        row++;
      }
    };
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resize?.observe(card);
    for (const node of card.querySelectorAll(
      '.oral-clip-bar, button.timeline-annotation-overlap-cycle-badge, .timeline-annotation-overlap-controls',
    ))
      resize?.observe(node);
    const mutation = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            record.type === 'childList' ||
            record.target === card ||
            record.attributeName === 'class' ||
            record.attributeName === 'aria-expanded',
        )
      )
        schedule();
    });
    mutation.observe(card, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ['class', 'style', 'data-overlap-back', 'aria-expanded'],
    });
    // Dialogs/menus portal outside the card; notice them so top-layer widgets can yield.
    const chrome = new MutationObserver(schedule);
    chrome.observe(document.body, { childList: true, subtree: true });
    const followPointer = () => {
      if (originals.size > 0) schedule();
    };
    const hold = (event: PointerEvent) => {
      pressed = true;
      // Alt-drag creates on the track; top-layer widgets must not steal the press.
      if (event.altKey) {
        for (const node of [...originals.keys()]) restore(node);
      }
      if (
        document.activeElement === card &&
        event.target instanceof Element &&
        event.target.closest('[popover] button')
      )
        event.preventDefault();
    };
    const release = () => {
      pressed = false;
      schedule();
    };
    const yieldForChrome = () => {
      for (const node of [...originals.keys()]) restore(node);
      schedule();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Alt' || altDown) return;
      altDown = true;
      yieldForChrome();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Alt') return;
      altDown = false;
      schedule();
    };
    const clearAlt = () => {
      if (!altDown) return;
      altDown = false;
      schedule();
    };
    // Focus can leave the card on pointerdown; keep its controls until the click completes.
    card.addEventListener('pointerdown', hold, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('pointermove', followPointer);
    window.addEventListener('contextmenu', yieldForChrome, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', clearAlt);
    card.addEventListener('focusin', schedule);
    card.addEventListener('focusout', schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    update();
    return () => {
      card.removeEventListener('pointerdown', hold, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('pointermove', followPointer);
      window.removeEventListener('contextmenu', yieldForChrome, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', clearAlt);
      cancelAnimationFrame(frame);
      resize?.disconnect();
      mutation.disconnect();
      chrome.disconnect();
      card.removeEventListener('focusin', schedule);
      card.removeEventListener('focusout', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      for (const node of originals.keys()) restore(node);
    };
  }, [enabled]);
  return ref;
}
