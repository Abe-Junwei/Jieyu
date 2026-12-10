import type { Ref } from 'react';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

export function DesktopTranscriptionSourceMenu(props: {
  locale: Locale;
  name: string;
  disabled: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onChange: () => void;
}) {
  return (
    <span className="desktop-tx-source">
      <span className="desktop-tx-source-name" title={props.name}>
        {props.name}
      </span>
      <IconTipButton
        ref={props.buttonRef}
        className="desktop-tx-icon"
        label={t(props.locale, 'app.desktopTranscription.sourceAlignment.link')}
        disabled={props.disabled}
        aria-haspopup="dialog"
        onClick={props.onChange}
      >
        <JieyuIcon name="FileInput" className={JIEYU_ICON_INLINE} />
      </IconTipButton>
    </span>
  );
}
