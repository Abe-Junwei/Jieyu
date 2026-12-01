import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { IconTipButton } from '../components/ui/IconTip';
import { scriptLineHeightScale, storedFontSizeForLaneHeight } from '../utils/layerDisplayStyle';

const MIN_LANE_HEIGHT = 28;

/** Preview only; persistence stays in the existing layer-height command. */
export function DesktopTranscriptionLaneResize(props: {
  label: string;
  scriptTag?: string | null;
  onCommit: (height: number) => void;
}) {
  const cancelDrag = useRef(() => {});
  useEffect(() => () => cancelDrag.current(), []);
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    cancelDrag.current();
    const lane = event.currentTarget.closest('.desktop-tx-lane');
    if (!(lane instanceof HTMLElement)) return;
    const rows = Math.max(
      1,
      Number(getComputedStyle(lane).getPropertyValue('--tx-speaker-rows')) || 1,
    );
    const startY = event.clientY;
    const start = lane.getBoundingClientRect().height;
    const before = lane.style.getPropertyValue('--lane-height');
    const paint = (clientY: number) => {
      const next = Math.max(MIN_LANE_HEIGHT * rows, Math.round(start + clientY - startY));
      lane.style.setProperty('--lane-height', `${next}px`);
      const font = storedFontSizeForLaneHeight(
        next / rows,
        scriptLineHeightScale(props.scriptTag ?? null),
      );
      lane.style.setProperty('--tx-widget-preview-font', `${font}px`);
      return next;
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      lane.style.removeProperty('--tx-widget-preview-font');
      cancelDrag.current = () => {};
    };
    const cancel = () => {
      stop();
      if (before) lane.style.setProperty('--lane-height', before);
      else lane.style.removeProperty('--lane-height');
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    };
    const move = (pointer: PointerEvent) => {
      paint(pointer.clientY);
    };
    const up = (pointer: PointerEvent) => {
      const next = paint(pointer.clientY);
      stop();
      props.onCommit(Math.round(next / rows));
    };
    cancelDrag.current = cancel;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  };
  return (
    <IconTipButton
      className="desktop-tx-lane-resize"
      label={props.label}
      onPointerDown={onPointerDown}
    />
  );
}
