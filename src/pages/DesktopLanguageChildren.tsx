import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { projectLanguagePaths } from './projectLanguagePaths';
import { shownLanguageNames } from './shownLanguageNames';
import { useRef, useState } from 'react';
import { removedNames, type Draft, type useLanguageDraft } from './useLanguageDraft';
import { PanelButton } from '../components/ui/PanelButton';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import {
  DraftBranch,
  BranchRemove,
  LanguageBranch,
  useBranchFocus,
  useBranchLayout,
  navigateBranches,
} from './LanguageBranch';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { DirectoryInput } from './DirectoryInput';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import {
  directoryLanguageIds,
  isLanguageAncestor,
  parentMapFromNodes,
} from '../desktop/languageRoleNormalize';

type Node = DirectoryContext['model']['nodes'][number];
const trigger = (draft: Draft) =>
  draft.kind === 'dialect' ? 'dialect' : 'local-' + draft.parentId;

export function DesktopLanguageChildren({
  context,
  rootName,
  formId,
  drafts,
  setDrafts,
  removed,
  setRemoved,
  view: { root, children, dialects, locals, visible },
}: { context: DirectoryContext; rootName: string; formId: string } & ReturnType<
  typeof useLanguageDraft
>['childrenDraft']) {
  const { language, model } = context;
  const locale = useLocale();
  const tree = useBranchLayout();
  const { form, focus, findControl } = useBranchFocus(drafts);
  const paths = projectLanguagePaths(
    [
      ...model.nodes,
      ...drafts.map((draft) => ({
        id: draft.id,
        parentId: draft.parentId,
        name: { und: draft.name.trim() },
      })),
    ],
    locale,
  );
  const shown = shownLanguageNames(
    { nodes: model.nodes, displays: model.snapshot?.languageDisplays ?? [] },
    model.nodes.map((node) => node.id),
    locale,
  );
  const registered = (n: Node) => paths.get(n.id)!.label;
  const title = (n: Node) => shown.get(n.id) ?? registered(n);
  const accessible = (id: string) => {
    const current = paths.get(id)!;
    return [...paths.values()].some((item) => item.id !== id && item.label === current.label)
      ? current.path
      : current.label;
  };
  const parentById = parentMapFromNodes([
    ...model.nodes,
    ...drafts.map((draft) => ({ id: draft.id, parentId: draft.parentId })),
  ]);
  const roleIds = [
    ...(model.snapshot?.objectLanguages ?? []),
    ...(model.snapshot?.workingLanguages ?? []),
    ...model.lists.object.map((row) => ({ languageId: row.language.draftId })),
    ...model.lists.working.map((row) => ({ languageId: row.language.draftId })),
  ].map((row) => row.languageId);
  const directoryIds = directoryLanguageIds(roleIds, parentById);
  const assigned = (id: string) =>
    directoryIds.has(id) || roleIds.some((roleId) => isLanguageAncestor(roleId, id, parentById));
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
      { name: accessible(n.id) },
    );
  const toggle = (id: string) =>
    setRemoved((ids) => (ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]));
  const link = (n: Node) => (
    <PanelButton
      variant="ghost"
      size="compact"
      data-child={n.id}
      aria-label={accessible(n.id)}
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
  const field = (draft: Draft, index: number, owner: string): React.ReactNode => {
    const local = draft.kind === 'vernacular';
    const group = t(locale, local ? 'app.directory.vernaculars' : 'app.directory.dialects');
    const display = draft.name.trim() && paths.get(draft.id)!.label;
    const removeLabel = tf(locale, 'app.directory.removeVariety', {
      group,
      name: display ? accessible(draft.id) : String(index + 1),
    });
    if (draft.ready) {
      const children = entries(draft.id, 'vernacular');
      const open = children.find((d) => !d.ready);
      return (
        <DraftBranch
          key={draft.id}
          draft={{ ...draft, name: display }}
          removeLabel={removeLabel}
          onAdd={() => (open ? findControl(open.id)?.focus() : add('vernacular', draft.id))}
          onDiscard={() => discard(draft)}
        >
          {children.length > 0 && children.map((child, i) => field(child, i, draft.name))}
        </DraftBranch>
      );
    }
    const update = (patch: Partial<Draft>) =>
      setDrafts((current) => current.map((d) => (d.id === draft.id ? { ...d, ...patch } : d)));
    const same = (value: string) =>
      draft.name.trim() && value.trim().normalize() === draft.name.trim().normalize();
    const matches = [
      ...visible.filter(
        (n) => n.parentId === draft.parentId && same(dashboardTitle(n.name, locale)),
      ),
      ...drafts.filter((d) => d.id !== draft.id && d.parentId === draft.parentId && same(d.name)),
    ];
    return (
      <DraftEntry
        key={draft.id}
        {...{ context, draft, formId, group, index, owner, removeLabel, update }}
        matches={matches.map(({ id }) => ({ id, path: paths.get(id)!.path }))}
        onReady={() => {
          focus.current = trigger(draft);
        }}
        onCancel={() => discard(draft)}
        onReuse={(id) => {
          if (removed.includes(id)) toggle(id);
          discard(draft);
          focus.current = id;
        }}
      />
    );
  };
  const atRoot = language.id === root.id;
  const branch = (n: Node): React.ReactNode => {
    const current = n.id === language.id;
    const dialect = n.id === root.id;
    const editable = atRoot || current || n.parentId === language.id;
    const kind = dialect ? 'dialect' : 'vernacular';
    const group = entries(n.id, kind);
    const nested = dialect ? dialects : [];
    const leaves = locals.filter((child) => child.parentId === n.id);
    const pending = removed.includes(n.id);
    const open = group.find((draft) => !draft.ready);
    const canAdd = editable && (dialect || n.varietyKind === 'dialect');
    const hasChildren = !!(nested.length || leaves.length || group.length);
    const name = current ? rootName : title(n);
    const identity = registered(n);
    const label = dialect
      ? t(locale, 'app.directory.addDialect')
      : current
        ? t(locale, 'app.directory.addVernacular')
        : tf(locale, 'app.creation.localFor', { name: identity });
    return (
      <LanguageBranch
        key={n.id}
        group={identity}
        active={!!open || pending || (current && !hasChildren)}
        label={
          <>
            {current ? <strong>{name}</strong> : link(n)}
            <div className="variety-tools" data-removed={pending}>
              {canAdd && !pending && (
                <IconTipButton
                  className="icon-btn"
                  label={label}
                  name={dialect ? 'dialect' : 'local-' + n.id}
                  disabled={!assigned(n.id)}
                  onClick={() => {
                    if (!dialect && open) findControl(open.id)?.focus();
                    else add(kind, n.id);
                  }}
                >
                  <JieyuIcon name="Plus" className={JIEYU_ICON_INLINE} />
                </IconTipButton>
              )}
              {editable &&
                !current &&
                !open &&
                (pending ? (
                  <PanelButton
                    variant="subtle"
                    icon="Undo2"
                    size="compact"
                    aria-label={actionLabel(n)}
                    onClick={() => toggle(n.id)}
                  >
                    {t(locale, 'app.directory.undoRemoval')}
                  </PanelButton>
                ) : (
                  <BranchRemove
                    label={actionLabel(n)}
                    reason={blocked(n.id)}
                    onRemove={() => toggle(n.id)}
                  >
                    {trash}
                  </BranchRemove>
                ))}
            </div>
          </>
        }
      >
        {hasChildren && (
          <>
            {nested.map((child) => branch(child))}
            {leaves.map((child) => branch(child))}
            {group.map((draft, index) => field(draft, index, identity))}
          </>
        )}
      </LanguageBranch>
    );
  };
  return (
    <section className="directory-varieties">
      <FormDisclosure title={t(locale, 'app.directory.varieties')} initial>
        <div
          ref={form}
          className="directory-child-editor"
          onKeyDownCapture={protectCompositionEnter}
        >
          {removed.length > 0 && (
            <p role="status">
              {tf(locale, 'app.directory.pendingDeletion', {
                names: removedNames(visible, dialects, removed, title),
              })}
            </p>
          )}
          {!assigned(language.id) && <p>{t(locale, 'app.directory.assignRoleFirst')}</p>}
          <div className="variety-scroll">
            <div className="variety-headings" aria-hidden="true">
              <span>{t(locale, 'app.projectFields.target.language')}</span>
              <span>{t(locale, 'app.creation.dialect')}</span>
              <span>{t(locale, 'app.creation.local')}</span>
            </div>
            <ul
              ref={tree}
              onKeyDown={navigateBranches}
              className="variety-tree"
              aria-label={t(locale, 'app.directory.varieties')}
            >
              {branch(root)}
            </ul>
          </div>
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
    </section>
  );
}

function DraftEntry({
  context,
  draft,
  formId,
  group,
  index,
  owner,
  removeLabel,
  matches,
  update,
  onReady,
  onCancel,
  onReuse,
}: {
  context: DirectoryContext;
  draft: Draft;
  formId: string;
  group: string;
  index: number;
  owner: string;
  removeLabel: string;
  matches: { id: string; path: string }[];
  update: (patch: Partial<Draft>) => void;
  onReady: () => void;
  onCancel: () => void;
  onReuse: (id: string) => void;
}) {
  const { model } = context;
  const locale = useLocale();
  const inputRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const required = model.languageDefinitions.filter((field) => field.required);
  const accept = () => {
    const input = inputRef.current?.querySelector('input');
    if (!input?.reportValidity()) return;
    if (!validDesktopFields(required, draft.fieldValues ?? {})) {
      setAttempt((value) => value + 1);
      return;
    }
    onReady();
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
          onCancel();
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          accept();
        }
      }}
    />
  );
  return (
    <LanguageBranch
      key={draft.id}
      editing
      label={
        <div ref={inputRef} className="directory-local-entry">
          <div>
            {input}
            {!!matches.length && (
              <>
                <span role="status">
                  {tf(locale, 'app.creation.duplicateVariety', {
                    name: draft.name.trim(),
                    parent: owner,
                  })}
                </span>
                {matches.map((match) => (
                  <PanelButton
                    key={match.id}
                    size="compact"
                    variant="subtle"
                    onClick={() => onReuse(match.id)}
                  >
                    {tf(locale, 'app.creation.reuseIdentity', {
                      name: match.path,
                    })}
                  </PanelButton>
                ))}
              </>
            )}
            {required.length > 0 && (
              <DesktopCustomFields
                host={context.host}
                sessionId={context.sessionId}
                definitions={required}
                values={draft.fieldValues ?? {}}
                onChange={(fieldValues) => update({ fieldValues })}
                inlineErrors
                disabled={context.saving}
                validationAttempt={attempt + model.validationAttempt}
              />
            )}
          </div>
          <PanelButton
            variant="subtle"
            size="compact"
            aria-label={removeLabel}
            onClick={() => onCancel()}
          >
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="subtle"
            size="compact"
            disabled={!draft.name.trim()}
            onClick={accept}
          >
            {t(locale, matches.length ? 'app.creation.newIdentity' : 'app.directory.addVariety')}
          </PanelButton>
        </div>
      }
    />
  );
}
