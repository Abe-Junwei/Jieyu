import { IconTipButton } from './ui/IconTip';
import { JieyuIcon } from './ui/JieyuIcon';
import { t, tf, useLocale } from '../i18n';

/** Cycling selects a sentence; the separate arrow only changes this overlap's row layout. */
export function TimelineOverlapControls(props: {
  index: number;
  total: number;
  expanded: boolean;
  onCycle: () => void;
  onToggle: () => void;
}) {
  const locale = useLocale();
  return (
    <div
      className="timeline-annotation-overlap-controls"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <IconTipButton
        className="timeline-overlap-cycle"
        label={tf(locale, 'transcription.timeline.overlapCycleTitle', {
          index: props.index,
          total: props.total,
        })}
        onClick={(e) => {
          e.stopPropagation();
          props.onCycle();
        }}
      >
        {props.index}/{props.total}
      </IconTipButton>
      <IconTipButton
        className="timeline-overlap-toggle"
        aria-expanded={props.expanded}
        label={t(
          locale,
          props.expanded
            ? 'transcription.timeline.overlapTempCollapse'
            : 'transcription.timeline.overlapTempExpand',
        )}
        onClick={(e) => {
          e.stopPropagation();
          props.onToggle();
        }}
      >
        <JieyuIcon name={props.expanded ? 'ChevronUp' : 'ChevronDown'} />
      </IconTipButton>
    </div>
  );
}
