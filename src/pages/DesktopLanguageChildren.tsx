import type { Draft, useLanguageDraft } from './useLanguageDraft';
import { useLayoutEffect, useRef } from 'react';
import type { LanguageVarietyKind } from '../app/desktopProjectReadPageAccess';
import { PanelButton } from '../components/ui/PanelButton';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { FormInlineRow, FormListRow } from '../components/ui/FormLayout';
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
    model.nodes.some((n) => n.parentId === id)
      ? t(locale, 'app.directory.hasChildren')
      : model.schemes.some((s) => s.languageId === id)
        ? t(locale, 'app.directory.hasSchemes')
        : undefined;
  const trash = <JieyuIcon name="Trash2" className={JIEYU_ICON_INLINE} />;
  const assigned = [...model.lists.object, ...model.lists.working].some(
    (row) => row.language.draftId === language.id,
  );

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
  };
  if (language.varietyKind === 'vernacular' && children.length === 0) return null;

  return (
    <FormDisclosure
      title={t(locale, 'app.directory.varieties')}
      pending={
        removed.length ? tf(locale, 'app.directory.pendingCount', { count: removed.length }) : ''
      }
      caption={[
        children.length && !removed.length
          ? tf(locale, 'app.directory.childrenCount', { count: children.length - removed.length })
          : '',
        drafts.length ? tf(locale, 'app.directory.addedCount', { count: drafts.length }) : '',
      ]
        .filter(Boolean)
        .join(' · ')}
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
          return (
            <FormInlineRow
              key={kind}
              title={label}
              actions={
                canAdd && (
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
                    {t(
                      locale,
                      kind === 'dialect'
                        ? 'app.directory.addDialect'
                        : 'app.directory.addVernacular',
                    )}
                  </PanelButton>
                )
              }
            >
              <ul className="directory-children" aria-label={label}>
                {existing.map((child) => (
                  <FormListRow
                    key={child.id}
                    disabledReason={blocked(child.id)}
                    keepVisible={removed.includes(child.id)}
                    label={tf(
                      locale,
                      removed.includes(child.id)
                        ? 'app.directory.restoreLanguage'
                        : 'app.directory.deleteLanguage',
                      { name: dashboardTitle(child.name, locale) },
                    )}
                    action={
                      removed.includes(child.id) ? t(locale, 'app.directory.undoRemoval') : trash
                    }
                    onAction={() =>
                      setRemoved((ids) =>
                        ids.includes(child.id)
                          ? ids.filter((id) => id !== child.id)
                          : [...ids, child.id],
                      )
                    }
                  >
                    <PanelButton
                      variant="ghost"
                      data-child={child.id}
                      disabled={model.recordOpen}
                      onClick={() => context.chooseLanguage(child.id)}
                    >
                      {dashboardTitle(child.name, locale)}
                    </PanelButton>
                  </FormListRow>
                ))}
                {group.map((draft, index) => (
                  <FormListRow
                    key={draft.id}
                    label={tf(locale, 'app.directory.removeVariety', {
                      group: label,
                      name: draft.name.trim() || String(index + 1),
                    })}
                    action={trash}
                    onAction={() => remove(kind, group, index)}
                  >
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

                      onChange={(event) => {
                        const name = event.target.value;
                        setDrafts((drafts) =>
                          drafts.map((item) => (item.id === draft.id ? { ...item, name } : item)),
                        );
                      }}
                    />
                  </FormListRow>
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
