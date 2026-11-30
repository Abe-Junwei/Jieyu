import { useState } from 'react';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { t, type Locale } from '../i18n';
export function DesktopTranscriptionDocumentMenu(props: {
  locale: Locale;
  disabled: boolean;
  hasAudio?: boolean;
  onNew: () => void;
  onAttach?: () => void;
  onDetach?: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const items: ContextMenuItem[] = [
    { label: t(props.locale, 'app.desktopTranscription.newTextManuscript'), onClick: props.onNew },
  ];
  if (props.onAttach)
    items.push({
      label: t(
        props.locale,
        props.hasAudio
          ? 'app.desktopTranscription.changeRecording'
          : 'app.desktopTranscription.attachRecording',
      ),
      onClick: props.onAttach,
      separatorBefore: true,
    });
  if (props.onDetach)
    items.push({
      label: t(props.locale, 'app.desktopTranscription.detachRecording'),
      onClick: props.onDetach,
    });
  return (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        disabled={props.disabled}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom });
        }}
      >
        {t(props.locale, 'app.desktopTranscription.manuscriptMenu')}
      </button>
      {menu ? (
        <ContextMenu
          appearance="desktop-transcription"
          {...menu}
          items={items}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  );
}
