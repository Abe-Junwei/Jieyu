import type { Draft, useLanguageDraft } from './useLanguageDraft';
import { useLayoutEffect, useRef } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { FormListRow } from '../components/ui/FormLayout';
import { CreationInputTag } from '../components/desktop/CreationInputTag';
import { AddLocalVariety, VarietyRow } from '../components/desktop/VarietyRow';
import { DirectoryInput } from './DirectoryInput';
import type { DirectoryContext } from './DesktopLanguageDirectory';

type Node = DirectoryContext['model']['nodes'][number];
const trigger = (draft: Draft) =>
  draft.kind === 'dialect' ? 'dialect' : 'local-' + draft.parentId;

export function DesktopLanguageChildren({
  context,
  formId,
  drafts,
  setDrafts,
  removed,
  setRemoved,
  view: { children, dialects, locals, visible, counts },
}: { context: DirectoryContext; formId: string } & ReturnType<
  typeof useLanguageDraft
>['childrenDraft']) {
  const { language, model } = context;
  const locale = useLocale();
  const form = useRef<HTMLDivElement>(null);
  const focus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!focus.current) return;
    form.current?.querySelector<HTMLElement>('[name="' + CSS.escape(focus.current) + '"]')?.focus();
    focus.current = null;
  }, [drafts]);
  if (language.varietyKind === 'vernacular' && !children.length) return null;
  const title = (n: Node) => dashboardTitle(n.name, locale);
  const assigned = (id: string) =>
    [...model.lists.object, ...model.lists.working].some((row) => row.language.draftId === id);
  const blocked = (id: string) =>
    model.nodes.some((n) => n.parentId === id) || drafts.some((d) => d.parentId === id)
      ? t(locale, 'app.directory.hasChildren')
      : model.schemes.some((s) => s.languageId === id)
        ? t(locale, 'app.directory.hasSchemes')
        : undefined;
  const trash = <JieyuIcon name="Trash2" className={JIEYU_ICON_INLINE} />;
  const actionLabel = (n: Node) =>
    tf(
      locale,
      removed.includes(n.id) ? 'app.directory.restoreLanguage' : 'app.directory.deleteLanguage',
      { name: title(n) },
    );
  const toggle = (id: string) =>
    setRemoved((ids) => (ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]));
  const link = (n: Node) => (
    <PanelButton
      variant="ghost"
      size="compact"
      data-child={n.id}
      disabled={model.recordOpen}
      onClick={() => context.chooseLanguage(n.id)}
    >
      {title(n)}
    </PanelButton>
  );
  const add = (kind: Draft['kind'], parentId: string) => {
    const id = crypto.randomUUID();
    focus.current = id;
    setDrafts((current) => [...current, { id, kind, parentId, name: '' }]);
  };
  const entries = (parentId: string, kind: Draft['kind']) =>
    drafts.filter((d) => d.parentId === parentId && d.kind === kind);
  const discard = (draft: Draft) => {
    const group = entries(draft.parentId, draft.kind);
    const index = group.indexOf(draft);
    const next = group[index + 1] ?? group[index - 1];
    focus.current = next && !next.ready ? next.id : trigger(draft);
    setDrafts((current) => current.filter((d) => d.id !== draft.id));
  };
  const field = (draft: Draft, index: number, owner: string) => {
    const local = draft.kind === 'vernacular';
    const group = t(locale, local ? 'app.directory.vernaculars' : 'app.directory.dialects');
    const removeLabel = tf(locale, 'app.directory.removeVariety', {
      group,
      name: draft.name.trim() || String(index + 1),
    });
    if (draft.ready)
      return (
        <CreationInputTag
          key={draft.id}
          name={draft.name}
          disabled={false}
          removeLabel={removeLabel}
          onRemove={() => discard(draft)}
        >
          <span>{draft.name}</span>
        </CreationInputTag>
      );
    const update = (patch: Partial<Draft>) =>
      setDrafts((current) => current.map((d) => (d.id === draft.id ? { ...d, ...patch } : d)));
    const accept = () => {
      const input = form.current?.querySelector<HTMLInputElement>(
        '[name="' + CSS.escape(draft.id) + '"]',
      );
      if (!input?.reportValidity()) return;
      focus.current = trigger(draft);
      update({ ready: true, name: draft.name.trim().normalize() });
    };
    const input = (
      <DirectoryInput
        form={formId}
        name={draft.id}
        required
        pattern=".*\S.*"
        aria-label={tf(locale, 'app.directory.varietyEntry', { group, index: index + 1 })}
        value={draft.name}
        onChange={(e) => update({ name: e.target.value })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            discard(draft);
          }
          if (local && e.key === 'Enter') {
            e.preventDefault();
            accept();
          }
        }}
        validateValue={(value) => {
          const same = (name: string) => name.trim().normalize() === value.normalize();
          const duplicate =
            visible.some((n) => n.parentId === draft.parentId && same(title(n))) ||
            drafts.some((d) => d.id !== draft.id && d.parentId === draft.parentId && same(d.name));
          return value && duplicate
            ? tf(locale, 'app.creation.duplicateVariety', { name: value, parent: owner })
            : '';
        }}
      />
    );
    return local ? (
      <div key={draft.id} className="directory-local-entry">
        <div>{input}</div>
        <PanelButton variant="ghost" onClick={() => discard(draft)}>
          {t(locale, 'app.dashboard.cancel')}
        </PanelButton>
        <PanelButton disabled={!draft.name.trim()} onClick={accept}>
          {t(locale, 'app.directory.addVariety')}
        </PanelButton>
      </div>
    ) : (
      <FormListRow
        key={draft.id}
        label={removeLabel}
        action={trash}
        onAction={() => discard(draft)}
      >
        <VarietyRow name={<div>{input}</div>} />
      </FormListRow>
    );
  };
  const localList = (parent: Node, canAdd: boolean) => {
    const items = locals.filter((n) => n.parentId === parent.id);
    const group = entries(parent.id, 'vernacular');
    const hasItems = !!items.length || group.some((d) => d.ready);
    const nested = parent.id !== language.id;
    if (!canAdd && !hasItems) return null;
    return (
      <div className="creation-child-list" role="group" aria-label={title(parent)}>
        {hasItems && <span className="creation-kind">{t(locale, 'app.creation.local')}</span>}
        {items.map((n) => (
          <CreationInputTag
            key={n.id}
            name={title(n)}
            removeLabel={actionLabel(n)}
            disabled={false}
            disabledReason={blocked(n.id)}
            onRemove={() => toggle(n.id)}
            undo={removed.includes(n.id) ? t(locale, 'app.directory.undoRemoval') : undefined}
          >
            {link(n)}
          </CreationInputTag>
        ))}
        {group.map((draft, index) => field(draft, index, title(parent)))}
        {canAdd && !group.some((d) => !d.ready) && (
          <AddLocalVariety
            compact={hasItems}
            label={
              nested
                ? tf(locale, 'app.creation.localFor', { name: title(parent) })
                : t(locale, 'app.directory.addVernacular')
            }
            name={'local-' + parent.id}
            disabled={!assigned(parent.id) || removed.includes(parent.id)}
            onClick={() => add('vernacular', parent.id)}
          />
        )}
      </div>
    );
  };
  const root = !language.parentId;
  const dialectDrafts = entries(language.id, 'dialect');
  return (
    <FormDisclosure
      title={t(locale, 'app.directory.varieties')}
      pending={
        removed.length ? tf(locale, 'app.directory.pendingCount', { count: removed.length }) : ''
      }
      caption={
        !removed.length && (counts.dialects || counts.varieties)
          ? tf(locale, 'app.directory.varietySummary', counts)
          : ''
      }
    >
      <div ref={form} className="directory-child-editor" onKeyDownCapture={protectCompositionEnter}>
        {root && (
          <PanelButton
            name="dialect"
            className="form-disclosure-action"
            variant="ghost"
            size="compact"
            disabled={!assigned(language.id)}
            onClick={() => add('dialect', language.id)}
          >
            <JieyuIcon name="Plus" className={JIEYU_ICON_INLINE} />
            {t(locale, 'app.directory.addDialect')}
          </PanelButton>
        )}
        {removed.length > 0 && (
          <p role="status">
            {tf(locale, 'app.directory.pendingDeletion', {
              names: visible
                .filter((n) => removed.includes(n.id))
                .map((n) => {
                  const dialect = dialects.find((d) => d.id === n.parentId);
                  return dialect ? title(dialect) + ' / ' + title(n) : title(n);
                })
                .join(' · '),
            })}
          </p>
        )}
        {!assigned(language.id) && <p>{t(locale, 'app.directory.assignRoleFirst')}</p>}
        {(dialects.length > 0 || dialectDrafts.length > 0) && (
          <ul className="directory-children" aria-label={t(locale, 'app.directory.dialects')}>
            {dialects.map((n) => (
              <FormListRow
                key={n.id}
                disabledReason={blocked(n.id)}
                keepVisible={removed.includes(n.id)}
                label={actionLabel(n)}
                action={removed.includes(n.id) ? t(locale, 'app.directory.undoRemoval') : trash}
                onAction={() => toggle(n.id)}
              >
                <VarietyRow name={link(n)}>{localList(n, true)}</VarietyRow>
              </FormListRow>
            ))}
            {dialectDrafts.map((draft, index) => field(draft, index, context.label))}
          </ul>
        )}
        {localList(language, language.varietyKind === 'dialect')}
        {children
          .filter((n) => !n.varietyKind)
          .map((n) => (
            <PanelButton
              key={n.id}
              disabled={model.recordOpen}
              variant="ghost"
              onClick={() => context.chooseLanguage(n.id)}
            >
              {tf(locale, 'app.directory.unclassifiedVarieties', { names: title(n) })}
            </PanelButton>
          ))}
      </div>
    </FormDisclosure>
  );
}
