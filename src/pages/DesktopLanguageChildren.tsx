import { useLayoutEffect, useRef, useState } from 'react';
import type { LanguageVarietyKind } from '../app/desktopProjectReadPageAccess';
import { PanelButton } from '../components/ui/PanelButton';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { FormInlineRow } from '../components/ui/FormLayout';
import { DirectoryFooter } from './DirectoryFooter';
import { DirectoryInput } from './DirectoryInput';
import type { DirectoryContext } from './DesktopLanguageDirectory';

const varietyKinds = ['dialect', 'vernacular'] as const;
type Draft = { id: string; kind: LanguageVarietyKind; name: string };

export function DesktopLanguageChildren({ context }: { context: DirectoryContext }) {
  const { language, model, editing, edit, run, client, sessionId } = context;
  const locale = useLocale();
  const children = model.nodes.filter((child) => child.parentId === language.id);
  const unclassified = children.filter((child) => !child.varietyKind);
  const editingChildren = editing === 'child';
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [selected, setSelected] = useState<Partial<Record<LanguageVarietyKind, string>>>({});
  const form = useRef<HTMLFormElement>(null);
  const focus = useRef<string | null>(null);
  const returnFocus = useRef<LanguageVarietyKind | null>(null);

  useLayoutEffect(() => {
    if (!editingChildren && returnFocus.current) {
      focus.current = returnFocus.current;
      returnFocus.current = null;
      setDrafts([]);
      setSelected({});
    }
    if (!focus.current) return;
    const target = form.current?.elements.namedItem(focus.current);
    if (target instanceof HTMLElement) target.focus();
    focus.current = null;
  }, [drafts, editingChildren]);

  const add = (kind: LanguageVarietyKind) => {
    const id = crypto.randomUUID();
    focus.current = id;
    returnFocus.current = kind;
    setDrafts((current) => [...current, { id, kind, name: '' }]);
    edit('child');
  };
  const remove = (kind: LanguageVarietyKind, group: Draft[], index: number) => {
    const next = drafts.filter((draft) => draft.id !== group[index]?.id);
    const neighbor = group[index + 1] ?? group[index - 1];
    returnFocus.current = kind;
    focus.current = neighbor?.id ?? kind;
    setDrafts(next);
    setSelected((current) => ({ ...current, [kind]: neighbor?.id }));
    if (!next.length) edit('');
  };
  const save = () => {
    const snapshot = model.snapshot;
    if (
      !editingChildren ||
      !snapshot ||
      !drafts.length ||
      drafts.some((draft) => !draft.name.trim())
    )
      return;
    const inheritRole = (role: 'objectLanguages' | 'workingLanguages') => {
      const members = snapshot[role];
      if (!members.some((row) => row.languageId === language.id)) return members;
      return [
        ...members,
        ...drafts.map((draft) => ({ languageId: draft.id, orthographyId: null })),
      ];
    };
    const newLanguages = drafts.map((draft) => ({
      draftId: draft.id,
      parentId: language.id,
      varietyKind: draft.kind,
      definition: { name: { und: draft.name.trim() }, sourceType: 'user-custom' },
    }));
    run(async (operationId) => {
      const result = await client.updateProjectMetadata(
        sessionId,
        {
          id: snapshot.id,
          expectedRevision: snapshot.revision,
          patch: {
            objectLanguages: inheritRole('objectLanguages'),
            workingLanguages: inheritRole('workingLanguages'),
            newLanguages,
          },
        },
        operationId,
      );
      return { revision: result.revision };
    });
  };

  if (language.varietyKind === 'vernacular' && children.length === 0) return null;

  return (
    <FormDisclosure
      title={t(locale, 'app.directory.varieties')}
      {...(children.length
        ? { caption: tf(locale, 'app.directory.childrenCount', { count: children.length }) }
        : {})}
    >
      <form
        ref={form}
        className="directory-child-editor"
        onKeyDownCapture={protectCompositionEnter}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {varietyKinds.map((kind) => {
          const label = t(
            locale,
            kind === 'dialect' ? 'app.directory.dialects' : 'app.directory.vernaculars',
          );
          const existing = children.filter((child) => child.varietyKind === kind);
          const canAdd =
            language.varietyKind !== 'vernacular' &&
            (language.varietyKind !== 'dialect' || kind === 'vernacular');
          if (!canAdd && !existing.length) return null;
          const group = editingChildren ? drafts.filter((draft) => draft.kind === kind) : [];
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
                    <PanelButton
                      variant="ghost"
                      disabled={!current}
                      aria-label={tf(locale, 'app.directory.removeVariety', {
                        group: label,
                        name: current?.name.trim() || String(currentIndex + 1),
                      })}
                      onClick={() => remove(kind, group, currentIndex)}
                    >
                      {t(locale, 'app.directory.delete')}
                    </PanelButton>
                    <PanelButton
                      name={kind}
                      variant="ghost"
                      disabled={model.recordOpen && !editingChildren}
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
                  <li key={child.id}>{dashboardTitle(child.name, locale)}</li>
                ))}
                {group.map((draft, index) => (
                  <li key={draft.id}>
                    <DirectoryInput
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
          <p className="directory-unclassified-varieties">
            {tf(locale, 'app.directory.unclassifiedVarieties', {
              names: new Intl.ListFormat(locale).format(
                unclassified.map((child) => dashboardTitle(child.name, locale)),
              ),
            })}
          </p>
        )}
        {editingChildren && (
          <DirectoryFooter
            title={t(locale, 'app.directory.saveVarieties')}
            saveDisabled={drafts.length === 0 || drafts.some((draft) => !draft.name.trim())}
            cancel={() => edit('')}
          />
        )}
      </form>
    </FormDisclosure>
  );
}
