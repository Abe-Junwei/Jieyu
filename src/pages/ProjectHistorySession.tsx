import { DesktopHistoryEntry } from './DesktopHistoryEntry';
import { featureFlags } from '../ai/config/featureFlags';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { createContext, type ReactNode, type RefObject } from 'react';
import { t, useLocale } from '../i18n';
import {
  useProjectHistoryController,
  type ProjectHistoryEditor,
  type ProjectHistoryOptions,
} from './useProjectHistoryController';

export function blocksHistory(
  model: ReturnType<typeof useDesktopMetadataController>,
  editing = false,
) {
  return (
    !model.snapshot ||
    model.dirty ||
    model.recordOpen ||
    editing ||
    model.busy ||
    model.unknown ||
    model.failed ||
    !!model.conflict ||
    model.leaving
  );
}
export const ProjectHistoryContext = createContext<{
  editor: RefObject<ProjectHistoryEditor | null>;
  toolbar: (blocked: boolean, version: unknown) => ReactNode;
  busy: boolean;
} | null>(null);

export function ProjectHistorySession({
  children,
  ...options
}: ProjectHistoryOptions & { children: ReactNode }) {
  const { host, sessionId, projectId, disabled } = options;
  const locale = useLocale();
  const {
    editor,
    busy,
    selectedScope,
    unresolved,
    blockedProof,
    move,
    refreshEditor,
    check,
    closeProofBlock,
  } = useProjectHistoryController(options);
  const toolbar = (blocked: boolean, version: unknown) =>
    featureFlags.desktopOperationHistoryV1Enabled && sessionId && projectId ? (
      <DesktopHistoryEntry
        key={sessionId}
        host={host}
        sessionId={sessionId}
        scopeId={selectedScope}
        version={version}
        disabled={blocked || disabled || busy || unresolved}
        step={move}
        refresh={refreshEditor}
      />
    ) : null;
  return (
    <ProjectHistoryContext.Provider value={{ editor, busy, toolbar }}>
      {children}
      <ModalPanel
        isOpen={blockedProof || unresolved}
        hideCloseButton
        onClose={closeProofBlock}
        title={t(locale, unresolved ? 'app.history.title' : 'app.history.proofBlockTitle')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          unresolved ? (
            <PanelButton disabled={busy} onClick={() => void check()}>
              {t(locale, 'app.history.check')}
            </PanelButton>
          ) : (
            <PanelButton onClick={closeProofBlock}>{t(locale, 'app.history.close')}</PanelButton>
          )
        }
      >
        {unresolved ? (
          <p>{t(locale, 'app.history.unknown')}</p>
        ) : (
          <>
            <p>{t(locale, 'app.history.proofInUse')}</p>
            <p className="participant-field-hint">{t(locale, 'app.history.proofUnchanged')}</p>
          </>
        )}
      </ModalPanel>
    </ProjectHistoryContext.Provider>
  );
}
