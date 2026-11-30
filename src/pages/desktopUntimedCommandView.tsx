import { DesktopTranscriptionDocumentMenu } from './DesktopTranscriptionDocumentMenu';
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
  afterId,
  layer,
  hasPendingNext,
  ask,
  execute,
  cancel,
  setTitle,
  setAfterId,
  retryNext,
}: {
  input: {
    locale: Locale;
    selectedIds: readonly string[];
    hasAudio?: boolean;
    attachRecording?: () => void;
    detachRecording?: () => void;
  };
  owns: boolean;
  busy: boolean;
  frozen: boolean;
  error: string;
  currentOffer: UntimedCommandOffer | null;
  title: string;
  afterId: string;
  layer: { units: readonly { id: string; text: string }[] } | undefined;
  hasPendingNext: boolean;
  ask: (kind: 'paste' | 'new' | 'order' | 'add') => Promise<void>;
  execute: (texts?: string[]) => Promise<void>;
  cancel: () => void;
  setTitle: (value: string) => void;
  setAfterId: (value: string) => void;
  retryNext: () => void;
}) {
  return {
    controls: featureFlags.desktopTranscriptionUntimedEnabled ? (
      <div className="desktop-tx-untimed-actions">
        <DesktopTranscriptionDocumentMenu
          locale={input.locale}
          disabled={busy || frozen}
          onNew={() => void ask('new')}
          {...(input.hasAudio === undefined ? {} : { hasAudio: input.hasAudio })}
          {...(input.attachRecording ? { onAttach: input.attachRecording } : {})}
          {...(input.detachRecording ? { onDetach: input.detachRecording } : {})}
        />
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!owns || busy || frozen}
          onClick={() => void ask('paste')}
        >
          {t(input.locale, 'app.desktopTranscription.pasteText')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!owns || busy || frozen}
          onClick={() => {
            void ask('add');
          }}
        >
          {t(input.locale, 'app.desktopTranscription.addUntimed')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!owns || !input.selectedIds.length || busy || frozen}
          onClick={() => void ask('order')}
        >
          {t(input.locale, 'app.desktopTranscription.reorderUntimed')}
        </button>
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
      </div>
    ) : null,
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
          title={t(
            input.locale,
            currentOffer.kind === 'new'
              ? 'app.desktopTranscription.newTextManuscript'
              : 'app.desktopTranscription.reorderUntimed',
          )}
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
                disabled={busy || (currentOffer.kind === 'new' && !title.trim())}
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
          {currentOffer.kind === 'new' ? (
            <label>
              {t(input.locale, 'app.desktopTranscription.textManuscriptTitle')}
              <input
                autoFocus
                value={title}
                disabled={busy || frozen}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
          ) : (
            <label>
              {t(input.locale, 'app.desktopTranscription.moveAfter')}
              <select
                aria-label={t(input.locale, 'app.desktopTranscription.moveAfter')}
                value={afterId}
                disabled={busy || frozen}
                onChange={(event) => setAfterId(event.target.value)}
              >
                <option value="">{t(input.locale, 'app.desktopTranscription.moveToStart')}</option>
                {layer?.units
                  .filter((row) => !currentOffer.unitIds.includes(row.id))
                  .map((row, i) => (
                    <option key={row.id} value={row.id}>
                      {i + 1}. {row.text || row.id}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {error ? <p role="alert">{error}</p> : null}
        </ModalPanel>
      ) : null,
  };
}
