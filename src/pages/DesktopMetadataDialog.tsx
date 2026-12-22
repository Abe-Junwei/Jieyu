import { uniqueLanguages } from '../components/desktop/LanguageIdentityChoice';
import { ProjectHistoryContext, blocksHistory } from './ProjectHistorySession';
import { useProjectCloseEditor } from './useProjectCloseEditor';
import { useMetadataDialogFocus } from './useMetadataDialogFocus';
import { registerMetadataLanguage } from './desktopMetadataDraft';
import { useProjectRecordLeave } from './useProjectRecordLeave';
import { ProjectInfoWorkspace, type InfoTab } from './ProjectInfoWorkspace';
import { DesktopMetadataCloseGuard } from './DesktopMetadataCloseGuard';
import { MetadataDisclosure } from './MetadataDisclosure';
import '../styles/pages/desktop-fieldwork.css';
import { FormActionButtons, FormSectionHeading } from '../components/ui/FormLayout';
import { LegacyInfoPage } from './LegacyInfoPage';

import {
  desktopMetadataSections,
  TranscriptSource,
  CreationStamp,
} from './desktopMetadataSections';
import { featureFlags } from '../ai/config/featureFlags';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import { type ProjectInfoTab } from './DesktopProjectInfoPage';
import { useContext, useImperativeHandle, type Ref, useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopCreationLanguageRegistration } from '../components/desktop/DesktopCreationLanguageRegistration';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { MetadataKind, OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import { useDesktopMetadataController } from './useDesktopMetadataController';
import { t, tf, useLocale } from '../i18n';
import '../styles/pages/desktop-project-creation.css';
import '../styles/pages/desktop-fieldwork.css';

export function DesktopMetadataDialog({
  host,
  sessionId,
  kind,
  id,
  manuscript,
  onClose,
  closeEditor,
  leaveRef,
  onSource,
  returnToSource,
  nested,
  initialTab,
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
  initialTab?: InfoTab;
  closeEditor?: Ref<import('../desktop/projectClose').CloseEditor>;
  leaveRef?: Ref<(next: () => void) => void>;
}) {
  const locale = useLocale();
  const page = kind === 'project' && featureFlags.desktopProjectInfoTabsEnabled;
  const [tab, setTab] = useState<ProjectInfoTab>('basic');
  const nextAction = useRef<(() => void) | null>(null);
  const [sourceIntent, setSourceIntent] = useState<string | null>(null);
  const sourceButton = useRef<HTMLButtonElement>(null);
  const layout = page && featureFlags.desktopProjectInfoLayoutEnabled;
  const [module, setModule] = useState<InfoTab>(initialTab ?? 'basic');
  const destination = useRef<InfoTab | 'close' | null>(null);
  const finish = () => {
    const target = destination.current;
    destination.current = null;
    if (target === 'close') {
      onClose();
      nextAction.current?.();
      nextAction.current = null;
    } else if (target) setModule(target);
  };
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
    layout ? finish : undefined,
  );
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const [editingParticipant, setEditingParticipant] = useState(false);
  const history = useContext(ProjectHistoryContext);
  useImperativeHandle(page ? history?.editor : null, () => ({
    blocked: blocksHistory(model, editingParticipant),
    refresh: model.reloadHistory,
    dirty:
      model.dirty || model.recordOpen || editingParticipant || model.unknown || !!model.conflict,
  }));
  const leave = useProjectRecordLeave(formRoot, layout && (model.recordOpen || editingParticipant));
  useProjectCloseEditor(
    closeEditor,
    model,
    leave,
    editingParticipant,
    layout ? setModule : page ? setTab : undefined,
    () => {
      nextAction.current = null;
      destination.current = null;
      leave.clear();
      model.guard.blockerRef.current?.reset?.();
    },
  );
  useImperativeHandle(leaveRef, () => (next) => {
    if (model.busy || model.unknown || (!layout && model.recordOpen)) return;
    leave.guard(() => {
      if (layout) destination.current = 'close';
      nextAction.current = next;
      model.close();
    });
  });
  useEffect(() => {
    if (!model.leaving && (!layout || (!model.dirty && !model.busy && !model.unknown))) {
      nextAction.current = null;
      destination.current = null;
    }
    if (!model.leaving && !model.unknown && !model.busy) setSourceIntent(null);
  }, [model.leaving, model.unknown, model.busy, layout, model.dirty]);
  const stay = () => {
    destination.current = null;
    nextAction.current = null;
    model.stay();
    if (layout) leave.restoreField();
    if (sourceIntent) requestAnimationFrame(() => sourceButton.current?.focus());
  };
  const loaded = !!model.snapshot;
  const { location, setLocation, registration, setRegistration, focusRole } =
    useMetadataDialogFocus(loaded, returnToSource, sourceButton);
  const controls = {
    className: 'desktop-creation-dialog',
    titleClassName: 'creation-dialog-title',
    headerClassName: 'creation-dialog-header',
    bodyClassName: 'creation-dialog-body',
    footerClassName: 'creation-dialog-footer',
    closeLabel: t(locale, 'app.dashboard.close'),
  };
  const save = () =>
    void (model.unknown
      ? model.check()
      : model.save(layout ? setModule : page ? setTab : undefined));

  const saveDisabled =
    (kind === 'manuscript' &&
      featureFlags.desktopFieldworkPanelsEnabled &&
      !model.dirty &&
      !model.unknown) ||
    model.busy ||
    !loaded ||
    model.conflict !== null;
  const cancelDisabled = model.busy || model.unknown;
  const buttons = { cancel: model.close, cancelDisabled, disabled: saveDisabled, onSave: save };
  const actions = (
    <>
      {kind === 'manuscript' && featureFlags.desktopFieldworkPanelsEnabled && model.snapshot && (
        <CreationStamp value={model.snapshot.createdAt} locale={locale} />
      )}
      {model.pendingPeople > 0 && (
        <span className="metadata-stamp" role="status">
          {tf(locale, 'app.directory.pendingCount', { count: model.pendingPeople })}
        </span>
      )}
      <div className="metadata-actions">
        <FormActionButtons
          {...buttons}
          title={t(locale, model.unknown ? 'app.metadata.check' : 'app.metadata.save')}
        />
      </div>
    </>
  );
  const { basic, languages, custom, feedback, grouped, material, description } =
    desktopMetadataSections({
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
  return (
    <>
      {!nested && (
        <DesktopMetadataCloseGuard
          {...model.guard}
          unknown={model.guard.unknown || editingParticipant}
        />
      )}
      {layout ? (
        <ProjectInfoWorkspace
          {...{ host, sessionId, model, feedback, custom, save, leave }}
          editingParticipant={editingParticipant}
          onParticipantEdit={setEditingParticipant}
          tab={module}
          onLocation={() => {
            focusRole.current = 'location';
            setLocation(true);
          }}
          navigate={(next) => {
            if (model.unknown || model.busy) return;
            if (model.dirty) {
              destination.current = next;
              model.close();
            } else if (next === 'close') model.close();
            else setModule(next);
          }}
          cancel={() => {
            destination.current = null;
            nextAction.current = null;
            model.resetDraft();
          }}
          root={formRoot}
        />
      ) : page ? (
        <LegacyInfoPage
          {...{
            host,
            sessionId,
            model,
            tab,
            setTab,
            formRoot,
            basic,
            languages,
            custom,
            feedback,
            save,
          }}
        />
      ) : (
        <ModalPanel
          hideCloseButton
          containerRef={formRoot}
          {...controls}
          titleClassName="form-page-title"
          isOpen={!location && registration === null && !model.leaving}
          onClose={model.close}
          closeDisabled={model.busy || model.unknown}
          title={t(
            locale,
            kind === 'project' ? 'app.workspace.info' : 'app.workspace.manuscriptInfo',
          )}
          footer={actions}
        >
          {model.snapshot &&
            (grouped ? (
              <div className="metadata-groups">
                <FormSectionHeading>{t(locale, 'app.metadata.basic')}</FormSectionHeading>
                {basic}
                <TranscriptSource
                  {...{ model, locale, manuscript, kind, onSource, sourceButton, setSourceIntent }}
                />
                <FormSectionHeading>{t(locale, 'app.metadata.languageGroup')}</FormSectionHeading>
                {languages}
                {material}
                <MetadataDisclosure
                  page="manuscript"
                  group="source"
                  title={t(locale, 'app.metadata.sourceGroup')}
                  caption={model.description}
                >
                  {description}
                </MetadataDisclosure>
                {model.definitions.length > 0 && (
                  <MetadataDisclosure
                    page="manuscript"
                    group="custom"
                    title={t(locale, 'app.metadata.custom')}
                    caption={String(model.definitions.length)}
                  >
                    {custom}
                  </MetadataDisclosure>
                )}
              </div>
            ) : (
              <>
                {basic}
                {!onSource && languages}
                <TranscriptSource
                  {...{ model, locale, manuscript, kind, onSource, sourceButton, setSourceIntent }}
                />
                {onSource && languages}
                {custom}
              </>
            ))}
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
              <PanelButton
                disabled={cancelDisabled}
                onClick={() => {
                  if (layout && destination.current && destination.current !== 'close') {
                    model.resetDraft();
                    finish();
                  } else model.discard();
                }}
              >
                {t(locale, sourceIntent ? 'app.metadata.discardGo' : 'app.metadata.discard')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={model.busy || model.unknown || model.conflict !== null}
                onClick={() => {
                  if (layout && !destination.current) destination.current = 'close';
                  if (page) save();
                  else void model.save();
                }}
              >
                {t(
                  locale,
                  sourceIntent || (layout && destination.current && destination.current !== 'close')
                    ? 'app.metadata.saveGo'
                    : 'app.metadata.save',
                )}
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
          catalog={uniqueLanguages([
            ...model.catalog,
            ...[...model.lists.object, ...model.lists.working].map((row) => row.language),
          ])}
          fields={{
            host,
            sessionId,
            definitions: model.languageDefinitions.filter((item) => item.required),
          }}
          onClose={() => setRegistration(null)}
          onSave={(language) => {
            registerMetadataLanguage(model, registration, language);
            setRegistration(null);
          }}
        />
      )}
    </>
  );
}
