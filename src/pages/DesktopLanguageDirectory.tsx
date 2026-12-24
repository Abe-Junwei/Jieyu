import { languagePathSeparator } from '../desktop/languagePaths';
import { DirectoryRecovery } from './DirectoryFooter';
import { useDirectorySave } from './useDirectorySave';
import { useEditorFocus } from '../hooks/ui/useEditorFocus';
import { useDirectoryDetail } from './useDirectoryDetail';
import { languageDirectoryOptions, listedLanguages } from './languageDirectoryOptions';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { ProjectColumns } from './ProjectColumns';
import { useRef, useState, useImperativeHandle } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';

import { PanelButton } from '../components/ui/PanelButton';
import {
  LanguageDirectoryNavigation,
  DirectoryReturn,
  DirectoryPicker,
} from './LanguageDirectoryNavigation';
import { dashboardTitle } from './desktopDashboardDisplay';
import { useLocale, t } from '../i18n';
import { DesktopDistribution } from './DesktopDistribution';
import { DesktopLanguageRecords } from './DesktopLanguageRecords';
import { DesktopLanguageDetails } from './DesktopLanguageDetails';
import { SchemeCatalog } from './SchemeCatalog';
import '../styles/pages/desktop-language-directory.css';

import type { Props, VarietyPreview, DirectoryContext } from './projectDirectoryTypes';
export type { InfoDirectoryLayout } from './projectDirectoryTypes';
export type { DirectoryContext, DirectoryResult } from './projectDirectoryTypes';
export function DesktopLanguageDirectory({
  host,
  sessionId,
  model,
  tab,
  selectedNode,
  selectNode,
  manageSchemes,
  openDetail,
  layout,
}: Props) {
  const locale = useLocale();
  const verifying = useRef(false);
  const client = createDesktopClient(
    { desktopCall: host.desktopCall },
    { inspectRepeatedEdit: !!layout, checkOnly: () => verifying.current },
  );
  const [width, setWidth] = useLocalStorage<number | null>(`jieyu.projectInfo.width.${tab}`, null);
  const [showDetail, setShowDetail] = useState(openDetail);
  const directoryRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const directoryScroll = useRef(0);
  const [editing, setEditing] = useState('');
  const [profileVersion, resetProfile] = useState(0);
  const focus = useEditorFocus();
  const [localScheme, setLocalScheme] = useState('');
  const catalog = !!layout || tab === 'languages' || tab === 'orthographies';

  const { nodes, snapshot } = model;
  const [preview, previewVarieties] = useState<VarietyPreview>();
  const staged =
    preview?.drafts.filter((d) => d.ready && !nodes.some((node) => node.id === d.id)) ?? [];
  const navigation = preview
    ? languageDirectoryOptions(
        [
          ...nodes.filter((n) => !preview.removed.includes(n.id)),
          ...staged.map((d) => ({ id: d.id, name: { und: d.name }, parentId: d.parentId })),
        ],
        snapshot,
        selectedNode,
        true,
        locale,
      ).options
    : null;
  const { options, parts, id, root, inDirectory } = languageDirectoryOptions(
    nodes,
    snapshot,
    selectedNode,
    catalog,
    locale,
  );
  const selectedScheme = layout ? (layout.schemes.get(id) ?? '') : localScheme;
  const selectScheme = (value: string) =>
    layout ? layout.setSchemes(new Map(layout.schemes).set(id, value)) : setLocalScheme(value);
  const { detail, setDetail, failed, reload, loadedVersion, refreshing } = useDirectoryDetail(
    host,
    sessionId,
    id,
    model.historyVersion,
  );
  const deleting = editing.startsWith('delete/') ? editing.slice(7) : '';
  const rows = listedLanguages(
    options,
    new Set(
      [...(snapshot?.objectLanguages ?? []), ...(snapshot?.workingLanguages ?? [])].map(
        (row) => row.languageId,
      ),
    ),
  );
  const index = rows.findIndex((row) => row.id === deleting);
  const neighbor = rows[index + 1]?.id ?? rows[index - 1]?.id;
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
      if ((deleting && (saved || !layout)) || (!saved && editing === 'register')) {
        const target = deleting ? (saved ? neighbor : deleting) : id;
        setShowDetail(false);
        focus(directoryRef, `[data-node="${CSS.escape(target ?? id)}"]`, '.directory-choice');
      } else {
        setShowDetail(true);
        focus(
          detailRef,
          deleting ? '[data-delete-language]' : (restore ?? nameSelector),
          nameSelector,
        );
      }
    }
    if (tab === 'orthographies') {
      if (key === 'new') focus(detailRef, nameSelector);
      if (!key) {
        setShowDetail(true);
        resetProfile((value) => value + 1);
        focus(
          detailRef,
          ...(restore ? [restore] : []),
          ...(editing === 'new' && !saved ? ['[data-create-scheme]'] : []),
          nameSelector,
          '[data-create-scheme]',
        );
      }
    }
    if (!key && !saved) layout?.leave.clear();
    if (key) setShowDetail(true);
    if (key === 'register') focus(detailRef, 'input[role=combobox]', nameSelector);
    model.setRecordOpen(!!key && key !== 'rules');
    setEditing(key);
    setFailure('');
  };
  const { busy, retrySave, failure, setFailure, run, submitForClose } = useDirectorySave(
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
      edit(result?.rulesSaved ? 'rules' : '', undefined, true);
      if (result?.rulesSaved) resetProfile((v) => v + 1);
      layout?.leave.resume();
    },
  );
  const identity = useRef<{ snapshot: string; version: object }>(null);
  useImperativeHandle(layout?.leave.closeRecord, () => ({
    get busy() {
      return busy || !!detailRef.current?.querySelector('form[aria-busy=true]');
    },
    get pendingAction() {
      return model.recordOpen && !this.drafts.length;
    },
    get drafts(): import('../desktop/projectClose').CloseDraft[] {
      if (!model.recordOpen) return [];
      // Only a form explicitly opted into draft saving may participate. Never submit
      // a removal confirmation, grant, default change or a secondary action.
      const buttons = detailRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[data-form-command=submit]',
      );
      const submitter = Array.from(buttons ?? []).find(
        (button) => button.type === 'submit' && button.form?.dataset.projectCloseDraft === 'true',
      );
      if (!submitter?.form) return [];
      const snapshot = JSON.stringify([
        id,
        editing,
        ...Array.from(submitter.form.elements, (el) =>
          el instanceof HTMLInputElement
            ? [el.value, el.checked]
            : el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
              ? el.value
              : null,
        ),
      ]);
      if (identity.current?.snapshot !== snapshot) identity.current = { snapshot, version: {} };
      return [
        {
          area: t(
            locale,
            tab === 'languages' ? 'app.metadata.projectLanguages' : `app.directory.${tab}`,
          ),
          version: identity.current.version,
          unknown: !!retrySave,
          save: async () => {
            verifying.current = !!retrySave;
            try {
              return await submitForClose(submitter);
            } finally {
              verifying.current = false;
            }
          },
        },
      ];
    },
  }));
  const context: DirectoryContext | null =
    detail?.id === id
      ? {
          host,
          ...(layout && tab === 'languages' ? { previewVarieties } : {}),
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
            if (editing.startsWith('rules')) setEditing('');
            selectNode(next);
          },
          manageSchemes: () => {
            selectNode(id);
            manageSchemes();
          },
          label:
            tab !== 'languages'
              ? parts.join(languagePathSeparator)
              : dashboardTitle(detail.name, locale),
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
  return (
    <ProjectColumns
      catalog={catalog}
      narrowDetail={catalog && (showDetail || model.recordOpen || busy || !!retrySave || failed)}
      width={width ?? undefined}
      setWidth={setWidth}
    >
      <LanguageDirectoryNavigation
        {...{ tab, model, edit, layout }}
        options={navigation ?? options}
        staged={staged.map((d) => d.id)}
        selected={tab === 'languages' && !layout ? deleting || id : id}
        directoryRef={directoryRef}
        choose={(next) => {
          if (layout && next === id) {
            selectDetail();
            return;
          }
          const open = () => {
            setFailure('');
            if (editing.startsWith('rules')) setEditing('');
            selectNode(next);
            if (catalog) selectDetail();
          };
          if (layout) layout.leave.guard(open);
          else open();
        }}
        locked={
          (!layout && model.recordOpen) ||
          busy ||
          model.busy ||
          !!retrySave ||
          (!context && !failed)
        }
        unavailable={!context}
      />
      <div
        className="directory-content"
        ref={detailRef}
        data-editing={catalog && (!layout || tab === 'languages' || tab === 'orthographies')}
        data-unconfirmed={!!retrySave}
      >
        <fieldset
          key={loadedVersion}
          inert={refreshing}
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
          {!catalog && (
            <DirectoryPicker
              {...{ editing, id, selectNode }}
              options={options.filter((o) => o.id === id || rows.includes(o))}
            />
          )}
          {model.recordOpen && !retrySave && (!catalog || editing === 'register') && (
            <p role="status">{t(locale, 'app.directory.stay')}</p>
          )}
          {(failed ||
            (failure &&
              (layout ||
                !catalog ||
                editing === 'register' ||
                deleting ||
                editing === 'removeScheme'))) && (
            <div role="alert" tabIndex={-1}>
              {failed ? t(locale, 'app.directory.error') : failure}
              {failed && (
                <PanelButton
                  variant="subtle"
                  size="compact"
                  icon="RotateCcw"
                  onClick={() => {
                    setShowDetail(true);
                    focus(detailRef, nameSelector, '[data-create-scheme]');
                    reload();
                  }}
                >
                  {t(locale, 'app.directory.retry')}
                </PanelButton>
              )}
            </div>
          )}
          {context && tab === 'languages' && (
            <DesktopLanguageDetails key={`${context.language.id}/${profileVersion}`} {...context} />
          )}
          {context && tab === 'distribution' && <DesktopDistribution key={id} {...context} />}
          {context && tab === 'usage' && <DesktopLanguageRecords key={id} {...context} />}
          {context && tab === 'orthographies' && (
            <SchemeCatalog
              key={id + ':' + profileVersion}
              {...{ context, parts, inDirectory }}
              selected={selectedScheme}
              select={selectScheme}
            />
          )}
        </fieldset>
        {layout?.footer}
        {retrySave && <DirectoryRecovery busy={busy} retry={retrySave} />}
      </div>
    </ProjectColumns>
  );
}
