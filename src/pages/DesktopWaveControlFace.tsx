import type { ReactNode } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';

/** Shared row face for the controls left of the waveform: icon, name, live value, affordance. */
export function DesktopWaveControlFace({
  icon,
  label,
  value,
  folded,
  chevron = true,
  trailing,
}: {
  icon: string;
  label: string;
  value?: string;
  folded: boolean;
  chevron?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <>
      <span className="desktop-tx-wave-control-icon">
        <JieyuIcon name={icon} />
      </span>
      {!folded && (
        <>
          <span className="desktop-tx-wave-control-label">{label}</span>
          {value !== undefined && <span className="desktop-tx-wave-control-value">{value}</span>}
          {trailing}
          {chevron && <JieyuIcon name="ChevronRight" className="desktop-tx-wave-control-chevron" />}
        </>
      )}
    </>
  );
}
