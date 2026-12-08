import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { t, type Locale } from '../i18n';
export function DesktopTranscriptionDocumentActions(props: {
  locale: Locale;
  disabled: boolean;
  hasAudio?: boolean;
  onNew: () => void;
  onAttach?: () => void;
  onDetach?: () => void;
}) {
  return (
    <>
      <IconTipButton
        className="desktop-tx-icon"
        label={t(props.locale, 'app.desktopTranscription.newTextManuscript')}
        disabled={props.disabled}
        onClick={props.onNew}
      >
        <JieyuIcon name="FilePlus" className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      {props.onAttach && !props.hasAudio ? (
        <IconTipButton
          className="desktop-tx-icon"
          label={t(
            props.locale,
            props.hasAudio
              ? 'app.desktopTranscription.changeRecording'
              : 'app.desktopTranscription.attachRecording',
          )}
          disabled={props.disabled}
          onClick={props.onAttach}
        >
          <JieyuIcon
            name={props.hasAudio ? 'Replace' : 'Paperclip'}
            className={JIEYU_ICON_INLINE}
          />
        </IconTipButton>
      ) : null}
      {props.hasAudio && props.onDetach ? (
        <IconTipButton
          className="desktop-tx-icon"
          label={t(props.locale, 'app.desktopTranscription.detachRecording')}
          disabled={props.disabled}
          onClick={props.onDetach}
        >
          <JieyuIcon name="Unlink" className={JIEYU_ICON_INLINE} />
        </IconTipButton>
      ) : null}
    </>
  );
}
