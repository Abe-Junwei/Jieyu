import { createPortal } from 'react-dom';
import { t, tf, type Locale } from '../i18n';
import type { DragHint } from './desktopTranscriptionLayerDrag';
import type { DesktopLayerDrag } from './useDesktopTranscriptionLayerDragController';

const HINT_KEY = {
  attach: 'app.desktopTranscription.layerHintAttach',
  before: 'app.desktopTranscription.layerHintBefore',
  after: 'app.desktopTranscription.layerHintAfter',
  root: 'app.desktopTranscription.layerHintRoot',
} as const;

const DONE_KEY = {
  attach: 'app.desktopTranscription.layerDoneAttach',
  before: 'app.desktopTranscription.layerDoneBefore',
  after: 'app.desktopTranscription.layerDoneAfter',
  root: 'app.desktopTranscription.layerDoneRoot',
} as const;

function hintText(locale: Locale, hint: DragHint, done: boolean): string {
  const key = done ? DONE_KEY[hint.kind] : HINT_KEY[hint.kind];
  if (hint.kind === 'root') return t(locale, key);
  return tf(locale, key, { name: hintName(hint.name, locale) });
}

function hintName(name: Record<string, string> | undefined, locale: Locale): string {
  if (name === undefined) return '';
  const preferred = locale.startsWith('zh') ? (name.zh ?? name.en) : (name.en ?? name.zh);
  return (preferred ?? Object.values(name)[0] ?? '').trim();
}

export function DesktopLayerDragReason(props: { locale: Locale; drag: DesktopLayerDrag }) {
  const hint = props.drag.reasonKey === null ? props.drag.hint : null;
  const text =
    props.drag.reasonKey !== null
      ? t(props.locale, props.drag.reasonKey)
      : hint
        ? hintText(props.locale, hint, false)
        : null;
  const done = props.drag.notice;
  return (
    <>
      {done ? (
        <div className="desktop-tx-drag-live" role="status">
          {hintText(props.locale, done, true)}
        </div>
      ) : null}
      {text === null
        ? null
        : createPortal(
            <div
              className="desktop-tx-drop-reason"
              style={chipPosition(props.drag.x, props.drag.y)}
            >
              {text}
            </div>,
            document.body,
          )}
    </>
  );
}

function chipPosition(x: number, y: number): { left: number; top: number } {
  const width = 240;
  const pad = 8;
  const height = 40;
  let left = x + 12;
  let top = y + 16;
  if (typeof window !== 'undefined') {
    if (left + width > window.innerWidth - pad) left = Math.max(pad, x - width - 12);
    if (top + height > window.innerHeight - pad) top = Math.max(pad, y - height - 8);
  }
  return { left, top };
}
