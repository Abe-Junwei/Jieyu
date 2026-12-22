import { inspectDesktopTextSave, type TextSaveRequest } from '../desktop/desktopTextSaveReceipt';
import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';
import type { DesktopTextDraft } from '../desktop/desktopTextDraft';
import { useLocation } from 'react-router-dom';
import { isTranscriptionWorkspacePathname } from '../utils/transcriptionWorkspaceRoute';
import { readDesktopWorkspaceTarget } from './desktopCorpusLocate';
import type { DraftResolution } from '../desktop/useDesktopDraftConflict';
import { useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { emitAfterWrite } from '../desktop/desktopDomainEvents';
import { readOpenProjectSession, rememberOpenProjectSession } from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { createDesktopUnitNoteActions } from './desktopUnitNoteActions';
import { useDesktopProjectReadQueries } from './useDesktopProjectReadQueries';

export function useDesktopProjectReadController(
  host: DesktopReadHost | null,
  includeMedia = true,
  locate: { manuscriptId: string; layerId: string } | null = null,
) {
  const locale = useLocale();
  const route = useLocation();
  const target =
    locate ??
    (isTranscriptionWorkspacePathname(route.pathname)
      ? readDesktopWorkspaceTarget(new URLSearchParams(route.search))
      : null);
  const [sessionId, setSessionId] = useState(readOpenProjectSession);
  const [writeError, setWriteError] = useState('');
  const shownSession = useRef(sessionId);
  const reads = useDesktopProjectReadQueries(host, sessionId, includeMedia, {
    manuscriptId: target?.manuscriptId,
    layerId: target?.layerId,
  });
  const model = reads.model;
  const selectionPending = reads.selectionPending;
  const notes = reads.notes;
  const error =
    writeError.length > 0
      ? writeError
      : reads.loadFailed
        ? t(locale, 'app.desktopRead.loadFailed')
        : '';
  const setError = setWriteError;

  const adoptOpenedSession = (nextSessionId: string) => {
    reads.dropSession(shownSession.current === nextSessionId ? null : shownSession.current);
    shownSession.current = nextSessionId;
    rememberOpenProjectSession(nextSessionId);
    setError('');
    setSessionId(nextSessionId);
  };

  const openFolder = () => {
    if (host === null) return;
    setError('');
    void host
      .chooseDesktopFolder()
      .then(async (picked) => {
        if (!('sessionId' in picked)) return;
        adoptOpenedSession(picked.sessionId);
      })
      .catch(() => {
        if (shownSession.current !== sessionId) return;
        setError(t(locale, 'app.desktopRead.loadFailed'));
      });
  };

  const selectManuscript = (manuscriptId: string, layerId?: string, nextSessionId?: string) => {
    if (host === null || (sessionId === null && nextSessionId === undefined)) return;
    setError('');
    reads.selectManuscript(manuscriptId, layerId, nextSessionId);
  };

  const forgetDeletedManuscript = (manuscriptId: string) => {
    if (host === null || sessionId === null) return;
    setError('');
    reads.forgetDeletedManuscript(manuscriptId);
  };

  /** Writes not yet on the event path (split, merge, boundary, mapping, undo) re-read through Query. */
  const reload = () => {
    if (host === null || sessionId === null) return Promise.resolve();
    const seen = sessionId;
    return reads.refetch(seen).catch((error: unknown) => {
      if (shownSession.current !== seen) return;
      throw error;
    });
  };

  /** `saved` was re-read. `refresh-failed` is already committed and must not be written again. */
  const saveText = (
    unitId: string,
    text: string,
    operationId?: string,
    textLayerId?: string,
    resolveDraft?: DraftResolution,
    notify = true,
    history?: Pick<DesktopTextDraft, 'groupId' | 'draftBasis' | 'replacement'> & {
      onBasis?: (basis: UnitTextBasis) => void;
    },
  ): Promise<'saved' | 'failed' | 'refresh-failed' | 'unknown'> => {
    if (host === null || sessionId === null) return Promise.resolve('failed');
    const seen = sessionId;
    const manuscriptId = model?.manuscriptId ?? '';
    setError('');
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    const layer = textLayerId === undefined ? {} : { textLayerId };
    return emitAfterWrite(
      client.updateUnitText(seen, {
        unitId,
        ...layer,
        text,
        ...(history?.groupId ? { groupId: history.groupId } : {}),
        ...(history?.replacement ? { replacement: history.replacement } : {}),
        ...(history?.draftBasis ? { draftBasis: history.draftBasis } : {}),
        ...(resolveDraft === undefined ? {} : { resolveDraft }),
        ...(operationId === undefined ? {} : { operationId }),
      }),
      () => ({ type: 'unit.textSaved', sessionId: seen, manuscriptId, unitId }),
    )
      .then(({ refreshed, value }) => {
        if (value.textBasis) history?.onBasis?.(value.textBasis);
        if (notify && !refreshed && shownSession.current === seen) {
          setError(t(locale, 'app.desktopRead.saveTextUnrefreshed'));
        }
        return refreshed ? 'saved' : 'refresh-failed';
      })
      .catch(async () => {
        if (operationId !== undefined) {
          try {
            const found = await inspectDesktopTextSave(
              client,
              seen,
              {
                unitId,
                ...layer,
                text,
                ...(history?.groupId ? { groupId: history.groupId } : {}),
                ...(history?.draftBasis ? { draftBasis: history.draftBasis } : {}),
                ...(history?.replacement ? { replacement: history.replacement } : {}),
                ...(resolveDraft ? { resolveDraft } : {}),
              },
              operationId,
              history?.onBasis,
            );
            if (found === 'committed') {
              if (notify && shownSession.current === seen) {
                setError(t(locale, 'app.desktopRead.saveTextUnrefreshed'));
              }
              return 'refresh-failed';
            }
          } catch {
            if (notify && shownSession.current === seen)
              setError(t(locale, 'app.desktopRead.saveTextUnknown'));
            return 'unknown';
          }
        }
        if (notify && shownSession.current === seen)
          setError(t(locale, 'app.desktopRead.saveTextFailed'));
        return 'failed';
      });
  };
  const persistTextDraft = (
    unitId: string,
    text: string,
    baseBody: string,
    textLayerId?: string,
    basis?: UnitTextBasis,
  ) => {
    if (host === null || sessionId === null) return Promise.resolve();
    if (!basis) return Promise.reject(new Error('text edit is not prepared'));
    return createDesktopClient({ desktopCall: host.desktopCall })
      .putTextDraft(sessionId, {
        unitId,
        ...(textLayerId === undefined ? {} : { textLayerId }),
        ...basis,
        rawInput: text,
        baseBody,
      })
      .then(() => undefined);
  };
  const readTextDraft = (unitId: string, textLayerId?: string) => {
    if (host === null || sessionId === null) return Promise.resolve(null);
    return createDesktopClient({ desktopCall: host.desktopCall }).readTextDraft(
      sessionId,
      unitId,
      textLayerId,
    );
  };
  const discardTextDraft = (unitId: string, textLayerId?: string) => {
    if (host === null || sessionId === null) return Promise.resolve();
    return createDesktopClient({ desktopCall: host.desktopCall })
      .discardTextDraft(sessionId, unitId, textLayerId)
      .then(() => undefined);
  };
  const undoEdit = (manuscriptId?: string) => {
    if (host === null || sessionId === null) return;
    setError('');
    void createDesktopClient({ desktopCall: host.desktopCall })
      .undoStep(sessionId, manuscriptId)
      .then(() => reload())
      .catch((error: unknown) => {
        if (shownSession.current !== sessionId) return;
        if (error instanceof Error && error.message === 'unit text undo is empty') return;
        setError(t(locale, 'app.desktopRead.loadFailed'));
      });
  };

  const splitUnit = (unitId: string, time: number) => {
    if (host === null || sessionId === null) return;
    setError('');
    void createDesktopClient({ desktopCall: host.desktopCall })
      .splitUnit(sessionId, { unitId, time })
      .then(() => reload())
      .catch(() => {
        if (shownSession.current !== sessionId) return;
        setError(t(locale, 'app.desktopRead.loadFailed'));
      });
  };

  const moveBoundary = (leftId: string, rightId: string, time: number) => {
    if (host === null || sessionId === null) return;
    setError('');
    void createDesktopClient({ desktopCall: host.desktopCall })
      .updateBoundary(sessionId, { leftId, rightId, time })
      .then(() => reload())
      .catch(() => {
        if (shownSession.current !== sessionId) return;
        setError(t(locale, 'app.desktopRead.loadFailed'));
      });
  };

  const noteActions = createDesktopUnitNoteActions({
    host,
    sessionId,
    unitIds: model?.units.map((unit) => unit.id) ?? [],
    notes,
    isShown: (seen) => shownSession.current === seen,
    refetchNotes: reads.refetchNotes,
    clearError: () => setError(''),
    showLoadFailed: () => setError(t(locale, 'app.desktopRead.loadFailed')),
  });

  return {
    sessionId,
    model,
    selectionPending,
    notes,
    historyManuscriptId: reads.historyManuscriptId,
    projectTitle: reads.projectTitle,
    error,
    openFolder,
    selectManuscript,
    selectConvertedLayer: reads.selectConvertedLayer,
    forgetDeletedManuscript,
    saveText,
    inspectTextSave: (
      draft: TextSaveRequest,
      operationId: string,
      onBasis?: ((basis: UnitTextBasis) => void) | undefined,
    ) => {
      if (host === null || sessionId === null)
        return Promise.reject(new Error('project session is missing'));
      return inspectDesktopTextSave(
        createDesktopClient({ desktopCall: host.desktopCall }),
        sessionId,
        draft,
        operationId,
        onBasis,
      );
    },
    prepareTextEdit: (unitId: string, textLayerId?: string) => {
      if (!host || !sessionId) return Promise.reject(new Error('project session is missing'));
      return createDesktopClient({ desktopCall: host.desktopCall }).prepareTextEdit(
        sessionId,
        unitId,
        textLayerId,
      );
    },
    persistTextDraft,
    readTextDraft,
    discardTextDraft,
    undoText: () => undoEdit(),
    refresh: reload,
    adoptOpenedSession,
    splitUnit,
    moveBoundary,
    ...noteActions,
  };
}
