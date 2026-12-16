import { DesktopMetadataCloseGuard } from './DesktopMetadataCloseGuard';
import { FormActionBar, FormActionButtons } from '../components/ui/FormLayout';
import { ProjectBasicInfo } from './ProjectBasicInfo';
import { DesktopLanguageDirectory } from './DesktopLanguageDirectory';
import {
  desktopMetadataSections,
  TranscriptSource,
  CreationStamp,
} from './desktopMetadataSections';
import { featureFlags } from '../ai/config/featureFlags';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import {
  ProjectInfoTitleActions,
  DesktopProjectInfoPage,
  type ProjectInfoTab,
} from './DesktopProjectInfoPage';
import { useImperativeHandle, type Ref, useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopCreationLanguageRegistration } from '../components/desktop/DesktopCreationLanguageRegistration';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { MetadataKind, OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { CreationRole } from './desktopProjectCreationDraft';
import { useDesktopMetadataController } from './useDesktopMetadataController';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-project-creation.css';
import '../styles/pages/desktop-fieldwork.css';

export function DesktopMetadataDialog({
  host,
  sessionId,
  kind,
  id,
  manuscript,
  onClose,
  leaveRef,
  onSource,
  returnToSource,
  nested,
}: {
  host: DesktopReadHost;
  sessionId: string;
  kind: MetadataKind;
  id: string;
  manuscript?: OverviewManuscript;
  onClose: () => void;
  onSource?: (id: string) => void;
  returnToSource?: boolean;
  nested?: boolean;
  leaveRef?: Ref<(next: () => void) => void>;
}) {
  const locale = useLocale();
  const page = kind === 'project' && featureFlags.desktopProjectInfoTabsEnabled;
  const [tab, setTab] = useState<ProjectInfoTab>('basic');
  const nextAction = useRef<(() => void) | null>(null);
  const [sourceIntent, setSourceIntent] = useState<string | null>(null);
  const sourceButton = useRef<HTMLButtonElement>(null);
  const model = useDesktopMetadataController(
    host,
    sessionId,
    kind,
    id,
    () => {
      if (sourceIntent && onSource) return onSource(sourceIntent);
      onClose();
      nextAction.current?.();
      nextAction.current = null;
    },
    sourceIntent !== null,
  );
  useImperativeHandle(leaveRef, () => (next) => {
    if (model.busy || model.unknown || model.recordOpen) return;
    nextAction.current = next;
    model.close();
  });
  useEffect(() => {
    if (!model.leaving) nextAction.current = null;
    if (!model.leaving && !model.unknown && !model.busy) setSourceIntent(null);
  }, [model.leaving, model.unknown, model.busy]);
  const stay = () => {
    model.stay();
    if (sourceIntent) requestAnimationFrame(() => sourceButton.current?.focus());
  };
  const loaded = !!model.snapshot;
  useEffect(() => {
    if (returnToSource && loaded) {
      const frame = requestAnimationFrame(() =>
        (sourceButton.current ?? document.getElementById('metadata-name'))?.focus(),
      );
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [loaded, returnToSource]);
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const [location, setLocation] = useState(false);
  const [registration, setRegistration] = useState<CreationRole | null>(null);
  const focusRole = useRef<CreationRole | 'location' | null>(null);
  useEffect(() => {
    if (registration !== null || location || focusRole.current === null) return;
    const role = focusRole.current;
    focusRole.current = null;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(
          role === 'location'
            ? `[data-metadata-return="${role}"]`
            : `[data-metadata-role="${role}"] input[role="combobox"]`,
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [registration, location]);
  const directory = page && featureFlags.desktopFieldworkPanelsEnabled;
  const [openSchemeDetail, setOpenSchemeDetail] = useState(false);
  const [selectedNode, selectNode] = useState('');
  const controls = {
    className: 'desktop-creation-dialog',
    titleClassName: 'creation-dialog-title',
    headerClassName: 'creation-dialog-header',
    bodyClassName: 'creation-dialog-body',
    footerClassName: 'creation-dialog-footer',
    closeLabel: t(locale, 'app.dashboard.close'),
  };
  const save = () => void (model.unknown ? model.check() : model.save(page ? setTab : undefined));
  const idle = !model.recordOpen && !model.dirty && !model.unknown && !model.busy;
  const saveDisabled = model.busy || !loaded || model.conflict !== null;
  const cancelDisabled = model.busy || model.unknown;
  const buttons = { cancel: model.close, cancelDisabled, disabled: saveDisabled, onSave: save };
  const actions = (
    <>
      {kind === 'manuscript' && featureFlags.desktopFieldworkPanelsEnabled && model.snapshot && (
        <CreationStamp value={model.snapshot.createdAt} locale={locale} />
      )}
      <div className="metadata-actions">
        <FormActionButtons
          {...buttons}
          title={t(locale, model.unknown ? 'app.metadata.check' : 'app.metadata.save')}
        />
      </div>
    </>
  );
  const { basic, languages, custom, feedback } = desktopMetadataSections({
    model,
    host,
    sessionId,
    kind,
    page,
    locale,
    onLocation: () => {
      focusRole.current = 'location';
      setLocation(true);
    },
    onRegister: (role) => {
      focusRole.current = role;
      setRegistration(role);
    },
  });
  const directoryPanel =
    directory && tab !== 'basic' && tab !== 'custom' ? (
      <DesktopLanguageDirectory
        {...{ host, sessionId, tab, model, selectedNode, selectNode }}
        openDetail={tab === 'orthographies' && openSchemeDetail}
        manageSchemes={() => {
          setOpenSchemeDetail(true);
          setTab('orthographies');
        }}
      />
    ) : null;
  return (
    <>
      {!nested && <DesktopMetadataCloseGuard {...model.guard} />}
      {page ? (
        <DesktopProjectInfoPage
          root={formRoot}
          tab={tab}
          directory={directory}
          setTab={(next) => {
            if (model.recordOpen) return;
            setOpenSchemeDetail(false);
            setTab(next);
          }}
          editing={model.recordOpen}
          actions={
            <ProjectInfoTitleActions
              name={loaded ? model.name : ''}
              close={idle ? model.close : null}
            />
          }
          footer={
            !model.recordOpen && (
              <FormActionBar
                dirty={model.dirty || model.unknown}
                {...buttons}
                title={t(locale, model.unknown ? 'app.metadata.check' : 'app.metadata.saveChanges')}
              />
            )
          }
          feedback={feedback}
          loaded={loaded}
          hasCustom={model.definitions.length > 0}
          sections={{
            basic: directory ? (
              <ProjectBasicInfo host={host} sessionId={sessionId} active={tab === 'basic'}>
                {basic}
              </ProjectBasicInfo>
            ) : (
              basic
            ),
            custom,
            languages: directory ? tab === 'languages' && directoryPanel : languages,
            orthographies: tab === 'orthographies' && directoryPanel,
            distribution: tab === 'distribution' && directoryPanel,
            usage: tab === 'usage' && directoryPanel,
          }}
        />
      ) : (
        <ModalPanel
          hideCloseButton
          containerRef={formRoot}
          {...controls}
          isOpen={!location && registration === null && !model.leaving}
          onClose={model.close}
          closeDisabled={model.busy || model.unknown}
          title={t(
            locale,
            kind === 'project' ? 'app.workspace.info' : 'app.workspace.manuscriptInfo',
          )}
          footer={actions}
        >
          {model.snapshot && (
            <>
              {basic}
              {!onSource && languages}
              <TranscriptSource
                {...{ model, locale, manuscript, kind, onSource, sourceButton, setSourceIntent }}
              />
              {onSource && languages}
              {custom}
            </>
          )}
          {feedback}
        </ModalPanel>
      )}
      {model.leaving && (
        <ModalPanel
          hideCloseButton
          {...controls}
          isOpen
          onClose={stay}
          title={t(locale, 'app.metadata.leave')}
          closeDisabled={model.busy || model.unknown}
          footer={
            <>
              <PanelButton variant="ghost" disabled={cancelDisabled} onClick={stay}>
                {t(locale, sourceIntent ? 'app.metadata.stayHere' : 'app.metadata.stay')}
              </PanelButton>
              <PanelButton disabled={cancelDisabled} onClick={model.discard}>
                {t(locale, sourceIntent ? 'app.metadata.discardGo' : 'app.metadata.discard')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={model.busy || model.unknown || model.conflict !== null}
                onClick={page ? save : () => void model.save()}
              >
                {t(locale, sourceIntent ? 'app.metadata.saveGo' : 'app.metadata.save')}
              </PanelButton>
            </>
          }
        >
          <p>{model.name}</p>
        </ModalPanel>
      )}
      {location && (
        <ModalPanel
          hideCloseButton
          {...controls}
          isOpen
          onClose={() => setLocation(false)}
          title={t(locale, 'app.dashboard.location')}
          footer={
            <PanelButton variant="primary" onClick={() => setLocation(false)}>
              {t(locale, 'app.dashboard.done')}
            </PanelButton>
          }
        >
          <p className="creation-full-path">{model.location}</p>
        </ModalPanel>
      )}
      {registration && (
        <DesktopCreationLanguageRegistration
          onClose={() => setRegistration(null)}
          onSave={(language) => {
            const known =
              model.catalog.find(
                (entry) =>
                  entry.draftId === language.draftId ||
                  (entry.iso6393 !== null && entry.iso6393 === language.iso6393),
              ) ?? language;
            model.setLists((previous) => ({
              ...previous,
              [registration]: previous[registration].some(
                (row) => row.language.draftId === known.draftId,
              )
                ? previous[registration]
                : [...previous[registration], { language: known, orthographyId: null }],
            }));
            setRegistration(null);
          }}
        />
      )}
    </>
  );
}
