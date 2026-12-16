import { DirectoryRecovery } from './DirectoryFooter';
import { useDirectorySave } from './useDirectorySave';
import { useEditorFocus } from '../hooks/ui/useEditorFocus';
import { useDirectoryDetail } from './useDirectoryDetail';
import { languageDirectoryOptions } from './languageDirectoryOptions';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { ProjectColumns } from './ProjectColumns';
import { useRef, useState } from 'react';
import {
  createDesktopClient,
  type ProjectLanguage,
  type ProfileChange,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
import { PanelButton } from '../components/ui/PanelButton';
import { LanguageDirectoryNavigation, DirectoryReturn } from './LanguageDirectoryNavigation';
import { dashboardTitle } from './desktopDashboardDisplay';
import { useLocale, t } from '../i18n';
import { DesktopDistribution } from './DesktopDistribution';
import { DesktopLanguageRecords } from './DesktopLanguageRecords';
import { DesktopLanguageDetails } from './DesktopLanguageDetails';
import { DesktopSchemes } from './DesktopSchemes';
import '../styles/pages/desktop-language-directory.css';

type Model = ReturnType<typeof useDesktopMetadataController>;
interface Props {
  host: DesktopReadHost;
  sessionId: string;
  model: Model;
  schemeTarget: string;
  manageSchemes: (schemeId: string) => void;
  tab: 'languages' | 'distribution' | 'usage' | 'orthographies';
  selectedNode: string;
  selectNode: (id: string) => void;
}
export type DirectoryResult = { revision?: number; select?: string; schemeId?: string } | void;
export interface DirectoryContext {
  manageSchemes: (schemeId?: string) => void;
  chooseLanguage: (id: string) => void;
  host: DesktopReadHost;
  language: ProjectLanguage;
  rootId: string;
  label: string;
  client: ReturnType<typeof createDesktopClient>;
  sessionId: string;
  model: Model;
  editing: string;
  edit: (id: string, restore?: string) => void;
  failure: string;
  clearFailure: () => void;
  saving: boolean;
  run: (write: (operationId: string) => Promise<DirectoryResult>) => void;
  save: (change: ProfileChange) => void;
}
export function DesktopLanguageDirectory({
  host,
  sessionId,
  model,
  tab,
  selectedNode,
  selectNode,
  manageSchemes,
  schemeTarget,
}: Props) {
  const locale = useLocale();
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const [width, setWidth] = useLocalStorage<number | null>(`jieyu.projectInfo.width.${tab}`, null);
  const [showDetail, setShowDetail] = useState(!!schemeTarget);
  const directoryRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const directoryScroll = useRef(0);
  const [editing, setEditing] = useState('');
  const [profileVersion, resetProfile] = useState(0);
  const focus = useEditorFocus();
  const [selectedScheme, selectScheme] = useState(schemeTarget);
  const catalog = tab === 'languages' || tab === 'orthographies';

  const { nodes, snapshot } = model;
  const { options, id, root } = languageDirectoryOptions(
    nodes,
    snapshot,
    selectedNode,
    catalog,
    locale,
  );
  const { detail, setDetail, failed, reload } = useDirectoryDetail(host, sessionId, id);
  const deleting = editing.startsWith('delete/') ? editing.slice(7) : '';
  const roots = options.filter((o) => !o.parent);
  const index = roots.findIndex((row) => row.id === deleting);
  const neighbor = roots[index + 1]?.id ?? roots[index - 1]?.id;
  const nameSelector = 'input[name="name"]';
  const selectDetail = () => {
    directoryScroll.current = directoryRef.current?.closest('.project-info-scroll')?.scrollTop ?? 0;
    setShowDetail(true);
    requestAnimationFrame(() => {
      const back = detailRef.current?.querySelector<HTMLElement>('.directory-return');
      if (back?.getClientRects().length) back.focus();
    });
  };
  const edit = (key: string, restore?: string, saved = false) => {
    if (!key && tab === 'languages') {
      resetProfile((value) => value + 1);
      if (deleting || (!saved && editing === 'register')) {
        const target = deleting ? (saved ? neighbor : deleting) : root;
        setShowDetail(false);
        focus(directoryRef, `[data-node="${CSS.escape(target ?? root)}"]`, '.directory-choice');
      } else {
        setShowDetail(true);
        focus(detailRef, restore ?? nameSelector, nameSelector);
      }
    }
    if (tab === 'orthographies') {
      if (key === 'new' || key === 'scheme')
        focus(detailRef, restore ?? nameSelector, nameSelector);
      if (key === 'default' || key === 'clearDefault') focus(detailRef, 'input[name=role]');
      if (!key) {
        if (editing === 'new' && !saved) {
          setShowDetail(false);
          focus(directoryRef, '[data-create-scheme]');
        } else {
          setShowDetail(true);
          focus(
            detailRef,
            ...(editing === 'clearDefault' ? ['[data-clear-default]'] : []),
            ...(editing === 'default' || editing === 'clearDefault'
              ? ['[data-scheme-default]']
              : []),
            '[data-scheme-edit]',
            '.scheme-empty h2',
          );
        }
      }
    }
    if (key) setShowDetail(true);
    if (key === 'register') focus(detailRef, 'input[role=combobox]', nameSelector);
    model.setRecordOpen(!!key);
    setEditing(key);
    setFailure('');
  };
  const { busy, retrySave, failure, setFailure, run } = useDirectorySave(
    model,
    editing,
    focus,
    detailRef,
    (result) => {
      if (tab === 'languages' && result?.revision !== undefined) {
        reload();
      }
      if (result?.schemeId !== undefined) selectScheme(result.schemeId);
      if (deleting && neighbor) selectNode(neighbor);
      else if (result?.select) selectNode(result.select);
      edit('', undefined, true);
    },
  );
  const context: DirectoryContext | null =
    detail?.id === id
      ? {
          host,
          language: detail,
          rootId: root,
          failure,
          saving: busy,
          clearFailure: () => setFailure(''),
          chooseLanguage: (next) => {
            setShowDetail(true);
            focus(
              detailRef,
              ...(next === detail.parentId ? [`[data-child="${CSS.escape(id)}"]`] : []),
              nameSelector,
            );
            selectNode(next);
          },
          manageSchemes: (target = '') => {
            selectNode(id);
            manageSchemes(target);
          },
          label: dashboardTitle(detail.name, locale),
          editing,
          model,
          sessionId,
          client,
          edit,
          run,
          save: (change) =>
            run(async (operationId) => {
              if (detail.revision === undefined) throw Error('missing revision');
              const updated = await client.updateLanguage(
                sessionId,
                {
                  id,
                  expectedRevision: detail.revision,
                  change,
                },
                operationId,
              );
              setDetail(updated);
            }),
        }
      : null;
  const schemes = model.schemes.filter((s) => s.languageId === id);
  const schemeId = (schemes.find((s) => s.id === selectedScheme) ?? schemes[0])?.id ?? '';
  return (
    <ProjectColumns
      catalog={catalog}
      narrowDetail={catalog && (showDetail || model.recordOpen || busy || !!retrySave || failed)}
      width={width ?? undefined}
      setWidth={setWidth}
    >
      <LanguageDirectoryNavigation
        {...{ tab, options, model, edit, schemeId, selectScheme }}
        selected={tab === 'languages' ? deleting || root : id}
        directoryRef={directoryRef}
        choose={(next) => {
          setFailure('');
          selectNode(next);
          if (tab === 'languages') selectDetail();
        }}
        openScheme={selectDetail}
        locked={model.recordOpen || busy || model.busy || !!retrySave || (!context && !failed)}
        unavailable={!context}
      />
      <div
        className="directory-content"
        ref={detailRef}
        data-editing={catalog && (!!editing || tab === 'languages')}
        data-unconfirmed={!!retrySave}
      >
        <fieldset
          className="directory-fields"
          disabled={busy || model.busy || model.unknown || !!retrySave}
        >
          {catalog && !model.recordOpen && !failed && (
            <DirectoryReturn
              directoryRef={directoryRef}
              scroll={directoryScroll}
              back={() => setShowDetail(false)}
            />
          )}
          <div className="directory-narrow" hidden={!!editing || catalog}>
            <select
              className="select-caret"
              aria-label={t(locale, 'app.directory.select')}
              value={id}
              disabled={!!editing}
              onChange={(e) => selectNode(e.target.value)}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.path}
                </option>
              ))}
            </select>
          </div>
          {model.recordOpen && !retrySave && (!catalog || editing === 'register') && (
            <p role="status">{t(locale, 'app.directory.stay')}</p>
          )}
          {(failed ||
            (failure &&
              (!catalog || editing === 'register' || deleting || editing === 'removeScheme'))) && (
            <div role="alert" tabIndex={-1}>
              {failed ? t(locale, 'app.directory.error') : failure}
              {failed && (
                <PanelButton
                  variant="ghost"
                  size="compact"
                  onClick={() => {
                    setShowDetail(true);
                    focus(detailRef, nameSelector, '[data-scheme-edit]', '.scheme-empty h2');
                    reload();
                  }}
                >
                  {t(locale, 'app.directory.retry')}
                </PanelButton>
              )}
            </div>
          )}
          {context && tab === 'languages' && (
            <DesktopLanguageDetails
              key={`${context.language.id}/${profileVersion}`}
              {...context}
              options={options}
            />
          )}
          {context && tab === 'distribution' && <DesktopDistribution {...context} />}
          {context && tab === 'usage' && <DesktopLanguageRecords {...context} />}
          {context && tab === 'orthographies' && (
            <DesktopSchemes {...context} selected={schemeId} />
          )}
        </fieldset>
        {retrySave && <DirectoryRecovery busy={busy} retry={retrySave} />}
      </div>
    </ProjectColumns>
  );
}
