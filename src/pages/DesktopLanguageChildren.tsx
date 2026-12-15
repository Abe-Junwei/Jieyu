import type { Draft, useLanguageDraft } from './useLanguageDraft';
import { useLayoutEffect, useRef, useState } from 'react';
import type { LanguageVarietyKind } from '../app/desktopProjectReadPageAccess';
import { PanelButton } from '../components/ui/PanelButton';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { FormInlineRow } from '../components/ui/FormLayout';
import { DirectoryInput } from './DirectoryInput';
import type { DirectoryContext } from './DesktopLanguageDirectory';

const varietyKinds = ['dialect', 'vernacular'] as const;
export function DesktopLanguageChildren({
  context,
  formId,
  drafts,
  setDrafts,
  removed,
  setRemoved,
}: { context: DirectoryContext; formId: string } & ReturnType<
  typeof useLanguageDraft
>['childrenDraft']) {
  const { language, model } = context;
  const locale = useLocale();
  const children = model.nodes.filter((child) => child.parentId === language.id);
  const unclassified = children.filter((child) => !child.varietyKind);
  const blocked = (id: string) =>
    model.nodes.some((node) => node.parentId === id) ||
    model.schemes.some((s) => s.languageId === id);
  const assigned = [...model.lists.object, ...model.lists.working].some(
    (row) => row.language.draftId === language.id,
  );
  const [selected, setSelected] = useState<Partial<Record<LanguageVarietyKind, string>>>({});
  const form = useRef<HTMLDivElement>(null);
  const focus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!focus.current) return;
    form.current?.querySelector<HTMLElement>(`[name="${CSS.escape(focus.current)}"]`)?.focus();
    focus.current = null;
  }, [drafts]);

  const add = (kind: LanguageVarietyKind) => {
    const id = crypto.randomUUID();
    focus.current = id;

    setDrafts((current) => [...current, { id, kind, name: '' }]);
  };
  const remove = (kind: LanguageVarietyKind, group: Draft[], index: number) => {
    const next = drafts.filter((draft) => draft.id !== group[index]?.id);
    const neighbor = group[index + 1] ?? group[index - 1];

    focus.current = neighbor?.id ?? kind;
    setDrafts(next);
    setSelected((current) => ({ ...current, [kind]: neighbor?.id }));
  };
  if (language.varietyKind === 'vernacular' && children.length === 0) return null;

  return (
    <FormDisclosure
      title={t(locale, 'app.directory.varieties')}
      {...(children.length
        ? { caption: tf(locale, 'app.directory.childrenCount', { count: children.length }) }
        : {})}
    >
      <div ref={form} className="directory-child-editor" onKeyDownCapture={protectCompositionEnter}>
        {removed.length > 0 && (
          <p role="status">
            {tf(locale, 'app.directory.pendingDeletion', {
              names: children
                .filter((child) => removed.includes(child.id))
                .map((child) => dashboardTitle(child.name, locale))
                .join(' · '),
            })}
          </p>
        )}
        {!assigned && <p>{t(locale, 'app.directory.assignRoleFirst')}</p>}
        {varietyKinds.map((kind) => {
          const label = t(
            locale,
            kind === 'dialect' ? 'app.directory.dialects' : 'app.directory.vernaculars',
          );
          const existing = children.filter((child) => child.varietyKind === kind);
          const canAdd =
            language.varietyKind === 'dialect'
              ? kind === 'vernacular'
              : !language.parentId && kind === 'dialect';
          if (!canAdd && !existing.length) return null;
          const group = drafts.filter((draft) => draft.kind === kind);
          const selectedIndex = group.findIndex((draft) => draft.id === selected[kind]);
          const currentIndex = group.length === 1 ? 0 : selectedIndex;
          const current = group[currentIndex];
          return (
            <FormInlineRow
              key={kind}
              title={label}
              actions={
                canAdd && (
                  <>
                    {current && (
                      <PanelButton
                        variant="ghost"
                        aria-label={tf(locale, 'app.directory.removeVariety', {
                          group: label,
                          name: current.name.trim() || String(currentIndex + 1),
                        })}
                        onClick={() => remove(kind, group, currentIndex)}
                      >
                        {t(locale, 'app.directory.delete')}
                      </PanelButton>
                    )}
                    <PanelButton
                      name={kind}
                      variant="ghost"
                      disabled={!assigned}
                      aria-label={t(
                        locale,
                        kind === 'dialect'
                          ? 'app.directory.addDialect'
                          : 'app.directory.addVernacular',
                      )}
                      onClick={() => add(kind)}
                    >
                      {t(locale, 'app.directory.addVariety')}
                    </PanelButton>
                  </>
                )
              }
            >
              <ul className="directory-children" aria-label={label}>
                {existing.map((child) => (
                  <li key={child.id}>
                    <PanelButton
                      variant="ghost"
                      disabled={model.recordOpen || removed.includes(child.id)}
                      onClick={() => context.chooseLanguage(child.id)}
                    >
                      {dashboardTitle(child.name, locale)}
                    </PanelButton>
                    <PanelButton
                      variant="ghost"
                      disabled={blocked(child.id)}
                      title={
                        blocked(child.id) ? t(locale, 'app.directory.languageInUse') : undefined
                      }
                      aria-label={tf(
                        locale,
                        removed.includes(child.id)
                          ? 'app.directory.restoreLanguage'
                          : 'app.directory.deleteLanguage',
                        { name: dashboardTitle(child.name, locale) },
                      )}
                      onClick={() =>
                        setRemoved((ids) =>
                          ids.includes(child.id)
                            ? ids.filter((id) => id !== child.id)
                            : [...ids, child.id],
                        )
                      }
                    >
                      {t(
                        locale,
                        removed.includes(child.id)
                          ? 'app.directory.undoRemoval'
                          : 'app.directory.delete',
                      )}
                    </PanelButton>
                  </li>
                ))}
                {group.map((draft, index) => (
                  <li key={draft.id}>
                    <DirectoryInput
                      form={formId}
                      name={draft.id}
                      required
                      pattern=".*\S.*"
                      aria-label={tf(locale, 'app.directory.varietyEntry', {
                        group: label,
                        index: index + 1,
                      })}
                      value={draft.name}
                      onFocus={() => setSelected((state) => ({ ...state, [kind]: draft.id }))}
                      onChange={(event) => {
                        const name = event.target.value;
                        setDrafts((drafts) =>
                          drafts.map((item) => (item.id === draft.id ? { ...item, name } : item)),
                        );
                      }}
                    />
                  </li>
                ))}
              </ul>
            </FormInlineRow>
          );
        })}
        {unclassified.length > 0 && (
          <div className="directory-unclassified-varieties">
            {unclassified.map((child) => (
              <PanelButton
                key={child.id}
                disabled={model.recordOpen}
                variant="ghost"
                onClick={() => context.chooseLanguage(child.id)}
              >
                {tf(locale, 'app.directory.unclassifiedVarieties', {
                  names: dashboardTitle(child.name, locale),
                })}
              </PanelButton>
            ))}
          </div>
        )}
      </div>
    </FormDisclosure>
  );
}
