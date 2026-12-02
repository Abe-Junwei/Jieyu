import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { DesktopTranscriptionDocumentActions } from './DesktopTranscriptionDocumentMenu';
import { featureFlags } from '../ai/config/featureFlags';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import { DesktopUntimedPasteDialog } from './DesktopUntimedPasteDialog';
import type { UntimedCommandOffer } from './desktopUntimedCommandContext';

/** Presentations of frozen paragraph commands; no writes or scope decisions. */
export function untimedCommandView({
  input,
  owns,
  busy,
  frozen,
  error,
  currentOffer,
  title,
  hasPendingNext,
  ask,
  execute,
  cancel,
  setTitle,
  retryNext,
}: {
  input: {
    locale: Locale;
    model: { manuscriptId: string | null } | null;
    hasAudio?: boolean;
    textWorkflow?: boolean;
    attachRecording?: () => void;
    detachRecording?: () => void;
  };
  owns: boolean;
  busy: boolean;
  frozen: boolean;
  error: string;
  currentOffer: Exclude<UntimedCommandOffer, { kind: 'add' }> | null;
  title: string;
  hasPendingNext: boolean;
  ask: (kind: 'paste' | 'new' | 'add') => Promise<void>;
  execute: (texts?: string[]) => Promise<void>;
  cancel: () => void;
  setTitle: (value: string) => void;
  retryNext: () => void;
}) {
  return {
    controls:
      featureFlags.desktopTranscriptionUntimedEnabled && input.model?.manuscriptId ? (
        <div
          className="desktop-tx-document-actions"
          role="group"
          aria-label={t(input.locale, 'app.desktopTranscription.manuscriptMenu')}
        >
          <DesktopTranscriptionDocumentActions
            locale={input.locale}
            disabled={busy || frozen}
            onNew={() => void ask('new')}
            {...(input.hasAudio === undefined ? {} : { hasAudio: input.hasAudio })}
            {...(input.attachRecording ? { onAttach: input.attachRecording } : {})}
            {...(input.detachRecording ? { onDetach: input.detachRecording } : {})}
          />
          {owns && input.textWorkflow !== false ? (
            <>
              <IconTipButton
                className="desktop-tx-icon"
                label={t(input.locale, 'app.desktopTranscription.pasteText')}
                disabled={busy || frozen}
                onClick={() => void ask('paste')}
              >
                <JieyuIcon name="ClipboardPaste" className={JIEYU_ICON_INLINE} />
              </IconTipButton>
              {input.hasAudio && input.textWorkflow !== true ? null : (
                <IconTipButton
                  className="desktop-tx-icon"
                  label={t(input.locale, 'app.desktopTranscription.addUntimed')}
                  disabled={busy || frozen}
                  onClick={() => void ask('add')}
                >
                  <JieyuIcon name="Plus" className={JIEYU_ICON_INLINE} />
                </IconTipButton>
              )}
            </>
          ) : null}
        </div>
      ) : null,
    notice: (
      <>
        {error && !currentOffer ? (
          <p role="alert">
            {error}
            {hasPendingNext ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => {
                  retryNext();
                }}
              >
                {t(input.locale, 'app.desktopRead.leaveRetry')}
              </button>
            ) : null}
          </p>
        ) : null}
      </>
    ),
    dialog:
      currentOffer?.kind === 'paste' ? (
        <DesktopUntimedPasteDialog
          locale={input.locale}
          afterLabel={currentOffer.afterLabel}
          single={currentOffer.single}
          saving={busy}
          frozen={frozen}
          error={error}
          onCancel={cancel}
          onConfirm={(texts) => void execute(texts)}
        />
      ) : currentOffer ? (
        <ModalPanel
          isOpen
          closeDisabled={busy || frozen}
          compact
          className="desktop-tx-orthography-dialog"
          bodyClassName="desktop-tx-orthography-form"
          title={t(input.locale, 'app.desktopTranscription.newTextManuscript')}
          closeLabel={t(input.locale, 'app.desktopTranscription.cancel')}
          onClose={cancel}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || frozen}
                onClick={cancel}
              >
                {t(input.locale, 'app.desktopTranscription.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !title.trim()}
                onClick={() => void execute()}
              >
                {t(
                  input.locale,
                  frozen ? 'app.desktopRead.leaveRetry' : 'app.desktopTranscription.confirmUntimed',
                )}
              </button>
            </>
          }
        >
          <label>
            {t(input.locale, 'app.desktopTranscription.textManuscriptTitle')}
            <input
              autoFocus
              value={title}
              disabled={busy || frozen}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          {error ? <p role="alert">{error}</p> : null}
        </ModalPanel>
      ) : null,
  };
}
