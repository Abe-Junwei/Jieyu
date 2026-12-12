import { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import {
  createDesktopClient,
  type DueDeletionReminder,
  type ManuscriptDeletePreview,
} from '../app/desktopProjectReadPageAccess';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import { t, useLocale } from '../i18n';
import { DesktopConversationPanel } from '../pages/DesktopConversationPanel';
import { DesktopCorpusQueryPanel } from '../pages/DesktopCorpusQueryPanel';
import { DesktopExchangePanel } from '../pages/DesktopExchangePanel';
import { DesktopDailyBackupPanel } from '../pages/DesktopDailyBackupPanel';
import { DesktopDeletedItemsPanel } from '../pages/DesktopDeletedItemsPanel';
import { DesktopDeletionReminderDialog } from '../pages/DesktopDeletionReminderDialog';
import { DesktopDraftLeaveDialog } from '../pages/DesktopDraftLeaveDialog';
import { DesktopManuscriptDeleteDialog } from '../pages/DesktopManuscriptDeleteDialog';
import { DesktopMediaReregisterPanel } from '../pages/DesktopMediaReregisterPanel';
import { DesktopProjectReadView } from '../pages/DesktopProjectReadView';
import { DesktopScopeNote } from '../pages/DesktopScopeNote';
import { DesktopSpeakerCatalogPanel } from '../pages/DesktopSpeakerCatalogPanel';
import { DesktopTranscriptionAcceptPanel } from '../pages/DesktopTranscriptionAcceptPanel';
import { ProjectCustomFieldManager } from '../pages/ProjectCustomFieldManager';
import { canConfirmManuscriptDelete } from '../pages/desktopManuscriptDelete';
import { readDesktopCorpusLocate } from '../pages/desktopCorpusLocate';
import { useDesktopProjectReadController } from '../pages/useDesktopProjectReadController';
import { layerTextStore } from '../pages/desktopTranscriptionTextKey';
import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';
import '../styles/pages/desktop-project-read.css';

export function DesktopProjectReadPage() {
  const locale = useLocale();
  const host = readDesktopProjectHost();
  const [searchParams] = useSearchParams();
  const locate = readDesktopCorpusLocate(searchParams);
  const read = useDesktopProjectReadController(
    host,
    true,
    locate === null ? null : { manuscriptId: locate.manuscriptId, layerId: locate.layerId },
  );
  const [focusUnitId, setFocusUnitId] = useState<string | null>(locate?.unitId ?? null);
  const [deletePreview, setDeletePreview] = useState<ManuscriptDeletePreview | null>(null);
  const [dueReminders, setDueReminders] = useState<DueDeletionReminder[] | null>(null);
  const [deletedReload, setDeletedReload] = useState(0);
  const [preparedUnitId, setPreparedUnitId] = useState<string | null>(null);
  const textBases = useRef(new Map<string, UnitTextBasis>());
  const preparation = useRef(0);
  const text = layerTextStore(read, true, textBases.current);
  const draft = useDesktopDraftGuard(text.save, text.store);
  useEffect(
    () => () => {
      preparation.current++;
      textBases.current.clear();
    },
    [],
  );
  useEffect(() => {
    const stopFlush = host?.onTextClose?.((token) => {
      void draft.flushForClose().then((result) => host.reportTextClose?.(result, token));
    });
    const stopDiscard = host?.onDiscardClose?.(() => {
      void draft.discard().then((ok) => host.reportTextClose?.(ok ? 'discarded' : 'unknown'));
    });
    return () => {
      stopFlush?.();
      stopDiscard?.();
    };
  }, [draft, host]);

  if (host === null) return <Navigate to="/" replace />;

  const selected = read.model?.manuscripts.find((item) => item.id === read.model?.manuscriptId);

  return (
    <section className="desktop-project-read">
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => draft.leave(read.openFolder)}
      >
        {t(locale, 'app.desktopRead.openFolder')}
      </button>
      {read.projectTitle.length > 0 ? <p>{read.projectTitle}</p> : null}
      {read.error.length > 0 ? <p role="alert">{read.error}</p> : null}
      {read.sessionId === null ||
      host.chooseImportFile === undefined ||
      host.chooseExportFile === undefined ? null : (
        <DesktopExchangePanel
          host={host}
          sessionId={read.sessionId}
          manuscriptId={read.model?.manuscriptId ?? null}
          desktopCall={host.desktopCall}
          chooseImportFile={host.chooseImportFile}
          chooseExportFile={host.chooseExportFile}
          onImported={read.refresh}
        />
      )}
      {read.model === null || host === null || read.sessionId === null ? null : (
        <DesktopCorpusQueryPanel
          host={host}
          sessionId={read.sessionId}
          onLocate={(manuscriptId, layerId, unitId) =>
            draft.leave(() => {
              setFocusUnitId(unitId);
              if (read.model?.manuscriptId !== manuscriptId || read.model.layerId !== layerId) {
                read.selectManuscript(manuscriptId, layerId);
              }
            })
          }
        />
      )}
      {read.sessionId === null ? null : (
        <DesktopConversationPanel host={host} sessionId={read.sessionId} />
      )}
      {read.model === null || host === null || read.sessionId === null ? null : (
        <DesktopSpeakerCatalogPanel
          host={host}
          sessionId={read.sessionId}
          units={read.model.units}
        />
      )}
      {read.model === null ? null : (
        <DesktopProjectReadView
          manuscripts={read.model.manuscripts}
          manuscriptId={read.model.manuscriptId}
          focusUnitId={focusUnitId}
          units={read.model.units}
          notes={read.notes}
          audioUrl={read.model.audioUrl}
          emptyLabel={t(locale, 'app.desktopRead.empty')}
          audioLabel={t(locale, 'app.desktopRead.audio')}
          textLabel={t(locale, 'app.desktopRead.text')}
          saveTextLabel={t(locale, 'app.desktopRead.saveText')}
          undoTextLabel={t(locale, 'app.desktopRead.undoText')}
          splitLabel={t(locale, 'app.desktopRead.split')}
          splitTimeLabel={t(locale, 'app.desktopRead.splitTime')}
          boundaryLabel={t(locale, 'app.desktopRead.boundary')}
          moveBoundaryLabel={t(locale, 'app.desktopRead.moveBoundary')}
          noteLabel={t(locale, 'app.desktopRead.note')}
          saveNoteLabel={t(locale, 'app.desktopRead.saveNote')}
          saveTimelineNoteLabel={t(locale, 'app.desktopRead.saveTimelineNote')}
          saveWaveformNoteLabel={t(locale, 'app.desktopRead.saveWaveformNote')}
          onSelectManuscript={read.selectManuscript}
          draft={draft.draft}
          onEditText={draft.edit}
          preparedUnitId={preparedUnitId}
          onUnitText={(unitId, savedText) => {
            const request = ++preparation.current;
            setPreparedUnitId(null);
            void (async () => {
              await text.store.prepare?.(unitId, savedText);
              const row = await read.readTextDraft(unitId);
              if (preparation.current !== request) return;
              draft.syncSaved(unitId, savedText);
              if (row) draft.restore(row, savedText);
              setPreparedUnitId(unitId);
            })().catch(() => {
              if (preparation.current === request) setPreparedUnitId(null);
            });
          }}
          onComposeText={draft.setComposing}
          onSaveText={() => void draft.commit()}
          onLeaveUnit={(go) => draft.leave(go)}
          onUndoText={read.undoText}
          onSplit={read.splitUnit}
          onMoveBoundary={read.moveBoundary}
          onSaveNote={read.saveUnitNote}
          onSaveTierNote={read.saveTierNote}
          noteSessionId={read.sessionId}
          noteDesktopCall={host.desktopCall}
          textNoteLabel={t(locale, 'app.desktopRead.textNote')}
          saveTextNoteLabel={t(locale, 'app.desktopRead.saveTextNote')}
        />
      )}
      {read.sessionId === null ? null : (
        <DesktopScopeNote
          sessionId={read.sessionId}
          desktopCall={host.desktopCall}
          scope={{ kind: 'project' }}
          label={t(locale, 'app.desktopRead.projectNote')}
          saveLabel={t(locale, 'app.desktopRead.saveProjectNote')}
        />
      )}
      {read.sessionId === null || selected === undefined ? null : (
        <DesktopScopeNote
          sessionId={read.sessionId}
          desktopCall={host.desktopCall}
          scope={{ kind: 'manuscript', manuscriptId: selected.id }}
          label={`${t(locale, 'app.desktopRead.manuscriptNote')}: ${manuscriptTitle(selected.title, locale)}`}
          saveLabel={`${t(locale, 'app.desktopRead.saveManuscriptNote')}: ${manuscriptTitle(selected.title, locale)}`}
        />
      )}
      {read.sessionId === null || read.model?.layerId == null ? null : (
        <DesktopScopeNote
          sessionId={read.sessionId}
          desktopCall={host.desktopCall}
          scope={{ kind: 'layer', layerId: read.model.layerId }}
          label={t(locale, 'app.desktopRead.layerNote')}
          saveLabel={t(locale, 'app.desktopRead.saveLayerNote')}
        />
      )}
      {read.sessionId === null ? null : (
        <DesktopMediaReregisterPanel sessionId={read.sessionId} desktopCall={host.desktopCall} />
      )}
      {read.sessionId === null ? null : (
        <DesktopDeletedItemsPanel
          sessionId={read.sessionId}
          desktopCall={host.desktopCall}
          reloadToken={deletedReload}
          onRestored={() => read.refresh()}
        />
      )}
      {read.model?.manuscriptId == null || host === null || read.sessionId === null ? null : (
        <DesktopTranscriptionAcceptPanel
          host={host}
          layerId={read.model.layerId}
          sessionId={read.sessionId}
          manuscriptId={read.model.manuscriptId}
          desktopCall={host.desktopCall}
          onAccepted={() => read.refresh()}
        />
      )}
      {read.model?.manuscriptId == null || host === null || read.sessionId === null ? null : (
        <button
          type="button"
          onClick={() => {
            const sessionId = read.sessionId;
            const manuscriptId = read.model?.manuscriptId;
            if (sessionId === null || manuscriptId == null) return;
            void createDesktopClient({ desktopCall: host.desktopCall })
              .previewManuscriptDelete(sessionId, manuscriptId)
              .then(setDeletePreview)
              .catch(() => setDeletePreview(null));
          }}
        >
          {t(locale, 'app.desktopRead.deleteManuscript')}
        </button>
      )}
      {read.model === null || host === null || read.sessionId === null ? null : (
        <button
          type="button"
          onClick={() => {
            const sessionId = read.sessionId;
            if (sessionId === null) return;
            void createDesktopClient({ desktopCall: host.desktopCall })
              .listDueReminders(sessionId)
              .then(setDueReminders)
              .catch(() => setDueReminders(null));
          }}
        >
          {t(locale, 'app.desktopRead.reminderOpen')}
        </button>
      )}
      {read.sessionId === null ||
      host.listDailyBackups === undefined ||
      host.restoreDailyBackup === undefined ? null : (
        <DesktopDailyBackupPanel
          sessionId={read.sessionId}
          listDailyBackups={host.listDailyBackups}
          restoreDailyBackup={host.restoreDailyBackup}
          listSourceAlignmentBackups={host.listSourceAlignmentBackups}
          restoreSourceAlignmentBackup={host.restoreSourceAlignmentBackup}
          openRestoredBackup={host.openRestoredBackup}
          beforeOpen={(proceed) => draft.leave(proceed)}
          onOpened={(sessionId) => read.adoptOpenedSession(sessionId)}
        />
      )}
      {dueReminders === null || host === null || read.sessionId === null ? null : (
        <DesktopDeletionReminderDialog
          items={dueReminders}
          onClose={() => setDueReminders(null)}
          onPurge={(id) => {
            const sessionId = read.sessionId;
            if (sessionId === null || host === null) return Promise.reject(new Error('missing'));
            return createDesktopClient({ desktopCall: host.desktopCall })
              .purgeManuscript(sessionId, id)
              .then(() => {
                setDueReminders(null);
                setDeletedReload((current) => current + 1);
                return read.refresh();
              });
          }}
          onRemoveFile={(id, operationId) => {
            const sessionId = read.sessionId;
            if (sessionId === null || host === null) return Promise.reject(new Error('missing'));
            return createDesktopClient({ desktopCall: host.desktopCall })
              .finishMediaCleanup(sessionId, id, operationId)
              .then((result) => {
                if (result.state === 'confirmed') {
                  setDueReminders(null);
                  setDeletedReload((current) => current + 1);
                  return read.refresh().then(() => result);
                }
                return result;
              });
          }}
          onShown={(item) => {
            const sessionId = read.sessionId;
            if (sessionId === null) return;
            const client = createDesktopClient({ desktopCall: host.desktopCall });
            if (item.target === 'manuscript') {
              void client.showManuscriptReminder(sessionId, item.id);
              return;
            }
            if (item.target === 'media') {
              void client.showRecordingReminder(sessionId, item.id);
              return;
            }
            const unreachable: never = item.target;
            return unreachable;
          }}
        />
      )}
      {deletePreview === null || host === null || read.sessionId === null ? null : (
        <DesktopManuscriptDeleteDialog
          preview={deletePreview}
          onCancel={() => setDeletePreview(null)}
          onConfirm={() => {
            const sessionId = read.sessionId;
            if (sessionId === null || !canConfirmManuscriptDelete(deletePreview)) return;
            const id = deletePreview.id;
            void createDesktopClient({ desktopCall: host.desktopCall })
              .deleteManuscript(sessionId, id)
              .then(() => {
                setDeletePreview(null);
                read.forgetDeletedManuscript(id);
              })
              .catch(() => setDeletePreview(null));
          }}
        />
      )}
      {draft.prompt === null ? null : (
        <DesktopDraftLeaveDialog
          failed={draft.prompt.failed}
          unknown={draft.unknown}
          saving={draft.saving}
          canRetry={draft.canRetry}
          onRetry={draft.retry}
          onDiscard={draft.discard}
          onStay={draft.stay}
        />
      )}
      {featureFlags.projectCustomFieldsEnabled && read.sessionId !== null ? (
        <ProjectCustomFieldManager desktopCall={host.desktopCall} sessionId={read.sessionId} />
      ) : null}
    </section>
  );
}

function manuscriptTitle(title: Record<string, string>, locale: string): string {
  return title[locale] ?? Object.values(title)[0] ?? '';
}

// Historical integration fixture, excluded from the production application.
export { DesktopProjectReadPage as DesktopHomePage };
