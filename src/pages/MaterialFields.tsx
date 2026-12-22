import { codeKey } from '../desktop/personCodeKey';
import { FormListRow } from '../components/ui/FormLayout';
import { useState, useEffect } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { useMaterialOptions } from './useMaterialOptions';
import {
  createDesktopClient,
  type MaterialTarget,
  type MaterialEdit,
  type MaterialRelations,
  type MaterialTerm,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { PanelButton } from '../components/ui/PanelButton';
import { MetadataDisclosure } from './MetadataDisclosure';
import { t, tf, useLocale } from '../i18n';
import {
  materialPatch,
  mergePeople,
  personLabels,
  termLabel,
  usedTerms,
  emptyEdit,
} from './materialDraft';
import { MaterialQuickPerson } from './MaterialQuickPerson';
import { MaterialPreview } from './MaterialPreview';
import { MaterialTermField } from './MaterialTermField';
import { MaterialPersonPicker } from './MaterialPersonPicker';
import { MaterialTermRemoval } from './MaterialTermRemoval';
type Props = {
  host: DesktopReadHost;
  sessionId: string;
  target: MaterialTarget;
  revision: number;
  generation: number;
  initial: MaterialRelations | undefined;
  edit: MaterialEdit | undefined;
  onPending?: (count: number) => void;
  change: (next?: MaterialEdit) => void;
  disabled: boolean;
  refreshSource?: () => Promise<unknown>;
};
export function MaterialFields(props: Props) {
  if (
    !featureFlags.desktopParticipantsEnabled ||
    !featureFlags.desktopFieldworkPanelsEnabled ||
    !props.initial
  )
    return null;
  const key = JSON.stringify([props.sessionId, props.target.id, props.revision, props.generation]);
  return <Editor key={key} {...props} initial={props.initial} />;
}
function Editor({
  target,
  revision,
  generation,
  refreshSource,
  onPending,
  sessionId,
  host,
  disabled,
  edit,
  change,
  initial,
}: Props & { initial: MaterialRelations }) {
  const locale = useLocale();
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const [quick, create] = useState<string>();
  const [picking, pick] = useState(false);
  const [removed, setRemoved] = useState<
    {
      row: MaterialEdit['people'][number];
      index: number;
      name: string;
      newPerson: MaterialEdit['newPeople'][number] | undefined;
      roles: MaterialEdit['newTerms'];
      revisions: MaterialEdit['termRevisions'];
    }[]
  >([]);

  useEffect(() => {
    onPending?.(removed.length);
  }, [removed.length, onPending]);

  const { data, show, preview, setPreview, busy, failure, load } = useMaterialOptions(
    client,
    sessionId,
    target,
    revision,
    generation,
    refreshSource,
  );
  const draft = edit ?? emptyEdit(initial);
  const options = data?.options;
  const terms: MaterialTerm[] = [
    ...(options?.terms ?? []),
    ...draft.newTerms.map((row) => ({
      id: row.draftId,
      label: row.label,
      kind: row.kind,
      builtin: false,
      revision: 0,
    })),
  ];
  const visible = [...draft.people];
  for (const entry of [...removed].sort((a, b) => a.index - b.index))
    visible.splice(entry.index, 0, entry.row);
  const allNew = [
    ...draft.newPeople,
    ...removed.flatMap((p) => (p.newPerson ? [p.newPerson] : [])),
  ];
  const byId = new Map(allNew.map((person) => [person.draftId, person]));
  const numbered = visible.flatMap((row) => byId.get(row.personId) ?? []);
  const person = personLabels(locale, { ...draft, newPeople: numbered }, data?.people ?? []);
  const role = (id: string) => {
    const term = terms.find((item) => item.id === id);
    return term ? termLabel(locale, term) : t(locale, 'app.material.unavailable');
  };
  const update = (values: Partial<MaterialEdit>, created?: MaterialTerm, known = options) => {
    const next = { ...draft, ...values };
    if (created)
      next.newTerms = [
        ...next.newTerms,
        { draftId: created.id, kind: created.kind, label: created.label },
      ];
    change(materialPatch(initial, next, known?.terms ?? []));
  };
  const locked = disabled || busy;
  const used = usedTerms(draft);
  function remove(row: MaterialEdit['people'][number]) {
    setRemoved([
      ...removed,
      {
        row,
        index: visible.indexOf(row),
        name: person(row.personId),
        newPerson: draft.newPeople.find((p) => p.draftId === row.personId),
        roles: draft.newTerms.filter((t) => row.roles.includes(t.draftId)),
        revisions: draft.termRevisions,
      },
    ]);
    update({ people: draft.people.filter((p) => p !== row) });
  }
  function undo(entry: (typeof removed)[number]) {
    const next = removed.filter((p) => p !== entry);
    const people = visible.filter((row) => !next.some((p) => p.row === row));
    const newTerms = [...draft.newTerms];
    const roles = entry.row.roles.map((id) => {
      const term = entry.roles.find((t) => t.draftId === id);
      if (!term) return id;
      const existing = newTerms.find(
        (t) => t.kind === term.kind && codeKey(t.label) === codeKey(term.label),
      );
      if (existing) return existing.draftId;
      newTerms.push(term);
      return id;
    });
    setRemoved(next);
    update({
      people: people.map((row) => (row === entry.row ? { ...row, roles } : row)),
      newTerms,
      newPeople: numbered.filter((p) => people.some((row) => row.personId === p.draftId)),
      termRevisions: { ...entry.revisions, ...draft.termRevisions },
    });
  }

  return (
    <>
      {failure && (
        <div className="metadata-source" role="alert">
          <span>
            {t(locale, failure === 'stale' ? 'app.material.stale' : 'app.workspace.loadFailed')}
          </span>
          <PanelButton
            variant="subtle"
            size="compact"
            disabled={locked}
            onClick={() => void load()}
          >
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </div>
      )}
      {busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
      <MetadataDisclosure
        page={target.kind}
        group="participants"
        initial
        title={t(locale, 'app.material.heading')}
        caption={[
          String(draft.people.length),
          removed.length
            ? tf(locale, 'app.directory.pendingCount', { count: removed.length })
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        {data && options && (
          <>
            <div className="material-roster">
              {visible.map((row) => {
                const gone = removed.find((p) => p.row.personId === row.personId);
                const name = gone?.name ?? person(row.personId);
                const action = t(
                  locale,
                  gone ? 'app.directory.undoRemoval' : 'app.directory.delete',
                );
                const record = data.people.find((p) => p.id === row.personId);
                const code = record?.code ?? name.split(' · ').at(-1);
                const title =
                  code && name.endsWith(' · ' + code) ? name.slice(0, -code.length - 3) : name;
                return (
                  <section key={row.personId} className="material-person" aria-label={name}>
                    <ul>
                      <FormListRow
                        action={action}
                        label={
                          gone ? action + ' ' + name : tf(locale, 'app.material.remove', { name })
                        }
                        keepVisible={!!gone}
                        disabledReason={locked ? t(locale, 'app.workspace.loading') : undefined}
                        onAction={() => (gone ? undo(gone) : remove(row))}
                      >
                        <div className="material-identity">
                          <strong>{title}</strong>
                          {title !== name && <span className="material-code">{code}</span>}
                        </div>
                      </FormListRow>
                    </ul>
                    {!gone && (
                      <MaterialTermField
                        person={name}
                        terms={terms}
                        disabled={locked}
                        kind="role"
                        ids={row.roles}
                        change={(roles, created) =>
                          update(
                            {
                              people: draft.people.map((item) =>
                                item === row ? { ...row, roles } : item,
                              ),
                            },
                            created,
                          )
                        }
                      />
                    )}
                  </section>
                );
              })}
              <PanelButton
                variant="subtle"
                icon="Plus"
                disabled={locked}
                onClick={async () => {
                  if (await load()) pick(true);
                }}
              >
                {t(locale, 'app.material.addPerson')}
              </PanelButton>
              {target.kind === 'manuscript' && (
                <div className="material-sources">
                  {(['source', 'timeline'] as const)
                    .filter((origin) =>
                      origin === 'source'
                        ? !!options.source?.people.length
                        : !!options.timeline.length,
                    )
                    .map((origin) => (
                      <PanelButton
                        variant="subtle"
                        key={origin}
                        disabled={locked}
                        onClick={() => void load(origin)}
                      >
                        {t(locale, `app.material.${origin}`)}
                      </PanelButton>
                    ))}
                </div>
              )}
            </div>
            {picking && (
              <MaterialPersonPicker
                people={data.people.filter((p) => !visible.some((row) => row.personId === p.id))}
                close={() => pick(false)}
                choose={(personId) => {
                  update({ people: [...draft.people, { personId, roles: [] }] });
                  pick(false);
                }}
                create={(alias) => {
                  pick(false);
                  create(alias);
                }}
              />
            )}
            {quick !== undefined && (
              <MaterialQuickPerson
                initialAlias={quick}
                host={host}
                sessionId={sessionId}
                definitions={data.fields}
                close={() => create(undefined)}
                apply={(entry) => {
                  update({
                    newPeople: [...draft.newPeople, entry],
                    people: [...draft.people, { personId: entry.draftId, roles: [] }],
                  });
                  create(undefined);
                }}
              />
            )}
            {preview && (
              <MaterialPreview
                {...{ person, role, draft, busy }}
                origin={preview.origin}
                close={() => setPreview(undefined)}
                candidates={
                  preview.origin === 'source'
                    ? (preview.options.source?.people ?? [])
                    : preview.options.timeline
                }
                apply={async (rows) => {
                  const fresh = await load(preview.origin);
                  if (!fresh) return;
                  const stillPending = removed.filter(
                    (p) => !rows.some((r) => r.personId === p.row.personId),
                  );
                  const remaining = visible.filter(
                    (row) =>
                      !removed.some((p) => p.row === row) ||
                      stillPending.some((p) => p.row === row),
                  );
                  setRemoved(stillPending.map((p) => ({ ...p, index: remaining.indexOf(p.row) })));
                  update({ people: mergePeople(draft.people, rows) }, undefined, fresh);
                  setPreview(undefined);
                }}
              />
            )}
          </>
        )}
      </MetadataDisclosure>
      <MetadataDisclosure
        page={target.kind}
        group="terms"
        initial
        title={t(locale, 'app.material.terms')}
        caption={String(draft.genres.length + draft.keywords.length)}
      >
        {data && options && (
          <>
            {(['genre', 'keyword'] as const).map((kind) => (
              <MaterialTermField
                key={kind}
                kind={kind}
                terms={terms}
                ids={draft[`${kind}s`]}
                disabled={locked}
                change={(ids, created) => update({ [`${kind}s`]: ids }, created)}
              />
            ))}
            <MaterialTermRemoval
              client={client}
              sessionId={sessionId}
              terms={options.terms.filter(
                (term) =>
                  !term.builtin &&
                  !used.has(term.id) &&
                  !removed.some((p) => p.row.roles.includes(term.id)),
              )}
              disabled={locked}
              removed={(id) =>
                show({
                  ...data,
                  options: { ...options, terms: options.terms.filter((term) => term.id !== id) },
                })
              }
            />
          </>
        )}
      </MetadataDisclosure>
    </>
  );
}
