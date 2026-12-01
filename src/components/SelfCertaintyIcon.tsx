import type { CSSProperties } from 'react';
import type { UnitSelfCertainty } from '../utils/unitSelfCertainty';
import { JieyuIcon } from './ui/JieyuIcon';

interface SelfCertaintyIconProps {
  certainty: UnitSelfCertainty;
  className?: string;
  title?: string;
  ariaLabel?: string;
  style?: CSSProperties;
}

const ICON: Record<UnitSelfCertainty, string> = {
  certain: 'Check',
  not_understood: 'CircleQuestionMark',
  uncertain: 'CircleDashedCheck',
};

const COLOR_CLASS: Record<NonNullable<UnitSelfCertainty>, string> = {
  certain: 'timeline-annotation-self-certainty--certain',
  not_understood: 'timeline-annotation-self-certainty--not-understood',
  uncertain: 'timeline-annotation-self-certainty--uncertain',
};

export function SelfCertaintyIcon({
  certainty,
  className,
  title,
  ariaLabel,
  style,
}: SelfCertaintyIconProps) {
  if (!certainty) return null;
  const certaintyStyleProps = style !== undefined ? { style } : {};
  return (
    <span
      className={['self-certainty-badge', className, COLOR_CLASS[certainty]]
        .filter(Boolean)
        .join(' ')}
      role="img"
      aria-label={ariaLabel}
      title={title}
      {...certaintyStyleProps}
    >
      <JieyuIcon
        name={ICON[certainty]}
        className={
          certainty === 'certain'
            ? 'jieyu-icon--certainty jieyu-icon--certainty-tick'
            : 'jieyu-icon--certainty'
        }
      />
    </span>
  );
}
