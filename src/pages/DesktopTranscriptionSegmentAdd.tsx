import { cloneElement, type ReactElement, type CSSProperties } from 'react';
import type { TimelineAnnotationItemProps } from '../components/TimelineAnnotationItem';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale } from '../i18n';

export function DesktopAddParagraphButton(props: {
  first?: boolean;
  disabled?: boolean;
  onAdd: () => void;
}) {
  const locale = useLocale();
  return (
    <IconTipButton
      className={`desktop-tx-add-paragraph${props.first ? ' is-first' : ''}`}
      label={t(
        locale,
        props.first
          ? 'app.desktopTranscription.addFirstParagraph'
          : 'app.desktopTranscription.addAfterParagraph',
      )}
      disabled={props.disabled === true}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.preventDefault();
      }}
      onClick={(event) => {
        event.stopPropagation();
        props.onAdd();
      }}
    >
      <JieyuIcon name="Plus" aria-hidden />
    </IconTipButton>
  );
}

/** The original span owns placement; the text box and add button share that span. */
export function DesktopTranscriptionSegmentAdd(props: {
  children: ReactElement<TimelineAnnotationItemProps>;
  onAdd?: (() => void) | undefined;
  disabled?: boolean;
  timeLabel?: string | undefined;
}) {
  if (!props.onAdd && !props.timeLabel) return props.children;
  const card = props.children.props;
  return (
    <div
      className="desktop-tx-addable-segment"
      data-untimed={card.resizable === false ? 'true' : undefined}
      style={{ left: card.left, width: card.width, ...card.frameStyle } as CSSProperties}
    >
      {cloneElement(props.children, {
        left: 0,
        width: '100%',
        frameStyle: { ...card.frameStyle, top: 0, bottom: 0, height: '100%' },
      })}
      {props.timeLabel ? (
        <span className="desktop-tx-aligned-time" title={props.timeLabel}>
          {props.timeLabel}
        </span>
      ) : null}
      {props.onAdd ? (
        <DesktopAddParagraphButton disabled={props.disabled === true} onAdd={props.onAdd} />
      ) : null}
    </div>
  );
}
