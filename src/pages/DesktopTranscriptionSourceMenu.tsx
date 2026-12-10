import { featureFlags } from '../ai/config/featureFlags';
import { useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

export function DesktopTranscriptionSourceMenu(props: {
  locale: Locale;
  name: string;
  disabled: boolean;
  onChange: () => void;
  onVersion: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const alignment = featureFlags.desktopSourceAlignmentV1Enabled;
  return (
    <span className="desktop-tx-source">
      <span className="desktop-tx-source-name" title={props.name}>
        {props.name}
      </span>
      <IconTipButton
        className="desktop-tx-icon"
        label={t(
          props.locale,
          alignment ? 'app.desktopTranscription.sourceAlignment.link' : 'app.material.change',
        )}
        disabled={props.disabled}
        aria-haspopup={alignment ? 'dialog' : 'menu'}
        aria-expanded={menu !== null}
        onClick={(event) => {
          if (alignment) {
            props.onChange();
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu(menu ? null : { x: rect.left, y: rect.bottom + 4 });
        }}
      >
        <JieyuIcon name="ArrowLeftRight" className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      {menu && !props.disabled && (
        <ContextMenu
          appearance="desktop-transcription"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: t(props.locale, 'app.material.changeMenu'), onClick: props.onChange },
            { label: t(props.locale, 'app.material.versionMenu'), onClick: props.onVersion },
          ]}
        />
      )}
    </span>
  );
}
