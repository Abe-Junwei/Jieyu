import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { ProjectColumns } from './ProjectColumns';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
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
  roles: ReactNode;
  tab: 'languages' | 'distribution' | 'usage' | 'orthographies';
  selectedNode: string;
  selectNode: (id: string) => void;
}
export interface DirectoryContext {
  host: DesktopReadHost;
  language: ProjectLanguage;
  label: string;
  client: ReturnType<typeof createDesktopClient>;
  sessionId: string;
  model: Model;
  editing: string;
  edit: (id: string) => void;
  run: (
    write: (operationId: string) => Promise<{ revision?: number; select?: string } | void>,
  ) => void;
  save: (change: ProfileChange) => void;
}
export function DesktopLanguageDirectory({
  host,
  sessionId,
  model,
  tab,
  selectedNode,
  selectNode,
  roles,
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
  const [detail, setDetail] = useState<ProjectLanguage | null>(null);
  const [busy, setBusy] = useState(false);
  const [retrySave, setRetrySave] = useState<(() => void) | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selectedScheme, selectScheme] = useState('');
  const catalog = tab === 'languages' || tab === 'orthographies';
  const lock = useRef(false);
  const { nodes, snapshot } = model;
  const members = new Set(
    [...(snapshot?.objectLanguages ?? []), ...(snapshot?.workingLanguages ?? [])].map(
      (row) => row.languageId,
    ),
  );
  const active = nodes.filter((n) => members.has(n.id));
  const id =
    active.find((n) => n.id === selectedNode)?.id ??
    snapshot?.objectLanguages[0]?.languageId ??
    active[0]?.id ??
    '';
  const name = (n: ProjectLanguage) => dashboardTitle(n.name, locale);
  const path = (n: ProjectLanguage) => {
    const parts = [name(n)];
    let parent = n.parentId;
    while (parent && parts.length <= nodes.length) {
      const p = nodes.find((x) => x.id === parent);
      if (!p) break;
      parts.unshift(name(p));
      parent = p.parentId;
    }
    return parts.join(' / ');
  };
  const options = active
    .map((n) => ({ id: n.id, parent: n.parentId ?? null, path: path(n), label: name(n) }))
    .sort((a, b) => a.path.localeCompare(b.path, locale));
  useEffect(() => {
    let current = true;
    setFailed(false);
    setDetail((old) => (old?.id === id ? old : null));
    if (id)
      void createDesktopClient({ desktopCall: host.desktopCall })
        .getLanguage(sessionId, id)
        .then((node) => {
          if (current) {
            setDetail(node);
            setFailed(!node);
          }
        })
        .catch(() => {
          if (current) setFailed(true);
        });
    return () => {
      current = false;
    };
  }, [id, sessionId, host.desktopCall, retry]);
  const selectDetail = () => {
    directoryScroll.current = directoryRef.current?.closest('.project-info-scroll')?.scrollTop ?? 0;
    setShowDetail(true);
    requestAnimationFrame(() => {
      const back = detailRef.current?.querySelector<HTMLElement>('.directory-return');
      if (back?.getClientRects().length) back.focus();
    });
  };
  const { validationAttempt, lists } = model;
  const invalidRoles =
    tab === 'languages' && validationAttempt > 0 && (!lists.object.length || !lists.working.length);
  useLayoutEffect(() => {
    if (invalidRoles) setShowDetail(false);
  }, [invalidRoles, validationAttempt]);
  const edit = (key: string) => {
    if (key === 'profile') {
      requestAnimationFrame(() =>
        detailRef.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus(),
      );
      return;
    }
    if (!key && tab === 'languages' && editing !== 'child') resetProfile((value) => value + 1);
    if (key) setShowDetail(true);
    model.setRecordOpen(!!key);
    setEditing(key);
    setFailed(false);
  };
  const run: DirectoryContext['run'] = (write) => {
    void perform(write, crypto.randomUUID());
  };
  const perform = async (write: Parameters<DirectoryContext['run']>[0], operationId: string) => {
    if (lock.current || !snapshot) return;
    lock.current = true;
    setBusy(true);
    model.setRecordOpen(true);
    setFailed(false);
    try {
      const result = await write(operationId);
      setRetrySave(null);
      await model.refreshDirectory(result?.revision ?? snapshot.revision);
      if (result?.select) selectNode(result.select);
      edit('');
    } catch (error) {
      if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) {
        setRetrySave(() => () => {
          void perform(write, operationId);
        });
        return;
      }
      setRetrySave(null);
      setFailed(true);
      model.setRecordOpen(!!editing || model.recordOpen);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const context: DirectoryContext | null =
    detail?.id === id
      ? {
          host,
          language: detail,
          label: name(detail),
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
      narrowDetail={catalog && showDetail}
      width={width ?? undefined}
      setWidth={setWidth}
    >
      <LanguageDirectoryNavigation
        {...{ tab, options, model, edit, schemeId, selectScheme }}
        roles={model.recordOpen || busy || model.busy || retrySave ? null : roles}
        selected={id}
        directoryRef={directoryRef}
        choose={(next) => {
          selectNode(next);
          if (tab === 'languages') selectDetail();
        }}
        openScheme={selectDetail}
        locked={model.recordOpen || busy || model.busy || !!retrySave || !context}
      />
      <fieldset
        disabled={busy || model.busy || model.unknown || !!retrySave}
        className="directory-content"
        ref={detailRef}
        data-editing={catalog && (!!editing || tab === 'languages')}
        onChange={() => {
          if (tab === 'languages' && !editing && !model.recordOpen) model.setRecordOpen(true);
        }}
      >
        {retrySave && (
          <legend role="alert">
            {t(locale, 'app.metadata.unknown')}{' '}
            <PanelButton variant="ghost" size="compact" disabled={busy} onClick={retrySave}>
              {t(locale, 'app.directory.retry')}
            </PanelButton>
          </legend>
        )}
        {catalog && !model.recordOpen && (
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
        {model.recordOpen && !retrySave && editing !== 'child' && (
          <p role="status">{t(locale, 'app.directory.stay')}</p>
        )}
        {failed && (
          <div role="alert">
            {t(locale, detail ? 'app.directory.failed' : 'app.directory.error')}
            {!detail && (
              <PanelButton variant="ghost" size="compact" onClick={() => setRetry((x) => x + 1)}>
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
