import { ProjectHistoryContext, blocksHistory } from './ProjectHistorySession';
import { useContext, useState, type ReactNode, type RefObject } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import {
  DesktopProjectInfoPage,
  ProjectInfoTitleActions,
  type ProjectInfoTab,
} from './DesktopProjectInfoPage';
import { DesktopLanguageDirectory, type DirectoryContext } from './DesktopLanguageDirectory';
import { FormActionBar } from '../components/ui/FormLayout';
import { featureFlags } from '../ai/config/featureFlags';
import { ProjectBasicInfo } from './ProjectBasicInfo';
import { t, useLocale } from '../i18n';
export function LegacyInfoPage({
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
}: {
  host: DesktopReadHost;
  sessionId: string;
  model: DirectoryContext['model'];
  tab: ProjectInfoTab;
  setTab: (tab: ProjectInfoTab) => void;
  formRoot: RefObject<HTMLDivElement | null>;
  basic: ReactNode;
  languages: ReactNode;
  custom: ReactNode;
  feedback: ReactNode;
  save: () => void;
}) {
  const locale = useLocale();
  const history = useContext(ProjectHistoryContext);
  const loaded = !!model.snapshot;
  const idle = !model.recordOpen && !model.dirty && !model.unknown && !model.busy;
  const buttons = {
    cancel: model.cancel,
    cancelDisabled: model.busy || model.unknown,
    disabled: model.busy || !loaded || !!model.conflict,
    onSave: save,
  };
  const directory = featureFlags.desktopFieldworkPanelsEnabled;
  const [openSchemeDetail, setOpenSchemeDetail] = useState(false);
  const [selectedNode, selectNode] = useState('');
  const directoryPanel =
    directory && tab !== 'basic' && tab !== 'custom' ? (
      <DesktopLanguageDirectory
        key={model.historyVersion}
        {...{ host, sessionId, tab, model, selectedNode, selectNode }}
        openDetail={tab === 'orthographies' && openSchemeDetail}
        manageSchemes={() => {
          setOpenSchemeDetail(true);
          setTab('orthographies');
        }}
      />
    ) : null;
  return (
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
        <>
          {history?.toolbar(blocksHistory(model), model.snapshot)}
          <ProjectInfoTitleActions
            name={loaded ? model.name : ''}
            close={idle ? model.close : null}
          />
        </>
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
  );
}
