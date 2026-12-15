import { useDirectorySave } from './useDirectorySave';
import { useEditorFocus } from '../hooks/ui/useEditorFocus';
import { useDirectoryDetail } from './useDirectoryDetail';
import { languageDirectoryOptions } from './languageDirectoryOptions';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { ProjectColumns } from './ProjectColumns';
import { useRef, useState, type ReactNode } from 'react';
import {
  createDesktopClient,
  type ProjectLanguage,
  type ProfileChange,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
import { PanelButton } from '../components/ui/PanelButton';
import { LanguageDirectoryNavigation } from './LanguageDirectoryNavigation';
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
  projectActions: ReactNode;
  manageSchemes: () => void;
  tab: 'languages' | 'distribution' | 'usage' | 'orthographies';
  selectedNode: string;
  selectNode: (id: string) => void;
}
export type DirectoryResult = { revision?: number; select?: string } | void;
export interface DirectoryContext {
  projectActions: ReactNode;
  manageSchemes: (id: string) => void;
  chooseLanguage: (id: string) => void;
  host: DesktopReadHost;
  language: ProjectLanguage;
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
  projectActions,
  manageSchemes,
}: Props) {
  const locale = useLocale();
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const [width, setWidth] = useLocalStorage<number | null>(`jieyu.projectInfo.width.${tab}`, null);
  const [showDetail, setShowDetail] = useState(false);
  const directoryRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLFieldSetElement>(null);
  const directoryScroll = useRef(0);
  const [editing, setEditing] = useState('');
  const [profileVersion, resetProfile] = useState(0);
  const focus = useEditorFocus();
  const [selectedScheme, selectScheme] = useState('');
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
          projectActions,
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
          manageSchemes: (value) => {
            selectNode(value);
            manageSchemes();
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
      <fieldset
        disabled={busy || model.busy || model.unknown || !!retrySave}
        className="directory-content"
        ref={detailRef}
        data-editing={catalog && (!!editing || tab === 'languages')}
      >
        {retrySave && (
          <legend role="alert">
            {t(locale, 'app.metadata.unknown')}{' '}
            <PanelButton variant="ghost" size="compact" disabled={busy} onClick={retrySave}>
              {t(locale, 'app.directory.retry')}
            </PanelButton>
          </legend>
        )}
        {catalog && !model.recordOpen && !failed && (
          <PanelButton
            className="directory-narrow directory-return"
            variant="ghost"
            onClick={() => {
              setShowDetail(false);
              requestAnimationFrame(() => {
                const aside = directoryRef.current;
                aside?.closest('.project-info-scroll')?.scrollTo({ top: directoryScroll.current });
                const target =
                  aside?.querySelector<HTMLElement>('.directory-choice[aria-current="true"]') ??
                  aside?.querySelector<HTMLElement>('select,input');
                target?.focus({ preventScroll: true });
              });
            }}
          >
            {t(locale, 'app.directory.backToDirectory')}
          </PanelButton>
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
        {model.recordOpen && !retrySave && (tab !== 'languages' || editing === 'register') && (
          <p role="status">{t(locale, 'app.directory.stay')}</p>
        )}
        {(failed || (failure && (tab !== 'languages' || editing))) && (
          <div role="alert" tabIndex={-1}>
            {failed ? t(locale, 'app.directory.error') : failure}
            {failed && (
              <PanelButton
                variant="ghost"
                size="compact"
                onClick={() => {
                  setShowDetail(true);
                  focus(detailRef, nameSelector);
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
          <DesktopSchemes {...context} selected={schemeId} select={selectScheme} />
        )}
      </fieldset>
    </ProjectColumns>
  );
}
