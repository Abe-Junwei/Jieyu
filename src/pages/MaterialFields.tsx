import { useState } from 'react';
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
import { MaterialTermPicker } from './MaterialTermPicker';
import { MaterialTermRemoval } from './MaterialTermRemoval';
type Props = {
  host: DesktopReadHost;
  sessionId: string;
  target: MaterialTarget;
  revision: number;
  generation: number;
  initial: MaterialRelations | undefined;
  edit: MaterialEdit | undefined;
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
  sessionId,
  host,
  disabled,
  edit,
  change,
  initial,
}: Props & { initial: MaterialRelations }) {
  const locale = useLocale();
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const [quick, create] = useState(false);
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
  const person = personLabels(locale, draft, data?.people ?? []);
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
        caption={String(draft.people.length)}
      >
        {data && options && (
          <>
            <div className="metadata-source">
              <select
                className="input"
                value=""
                aria-label={t(locale, 'app.material.addPerson')}
                disabled={locked}
                onChange={(e) =>
                  update({ people: [...draft.people, { personId: e.target.value, roles: [] }] })
                }
              >
                <option disabled value="">
                  {t(locale, 'app.material.addPerson')}
                </option>
                {data.people
                  .filter((p) => !draft.people.some((row) => row.personId === p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {person(p.id)}
                    </option>
                  ))}
              </select>
              <PanelButton
                variant="subtle"
                size="compact"
                icon="Plus"
                disabled={locked}
                onClick={async () => {
                  if (await load()) create(true);
                }}
              >
                {t(locale, 'app.material.quick')}
              </PanelButton>
            </div>
            {target.kind === 'manuscript' && (
              <div className="metadata-actions">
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
            {draft.people.map((row) => (
              <section
                className="material-person"
                key={row.personId}
                aria-label={person(row.personId)}
              >
                <div className="metadata-source">
                  <strong>{person(row.personId)}</strong>
                  <PanelButton
                    size="compact"
                    variant="subtle"
                    aria-label={tf(locale, 'app.material.remove', { name: person(row.personId) })}
                    disabled={locked}
                    onClick={() => update({ people: draft.people.filter((p) => p !== row) })}
                  >
                    {t(locale, 'app.directory.delete')}
                  </PanelButton>
                </div>
                <MaterialTermPicker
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
              </section>
            ))}
            {quick && (
              <MaterialQuickPerson
                host={host}
                sessionId={sessionId}
                definitions={data.fields}
                close={() => create(false)}
                apply={(entry) => {
                  update({
                    newPeople: [...draft.newPeople, entry],
                    people: [...draft.people, { personId: entry.draftId, roles: [] }],
                  });
                  create(false);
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
              terms={options.terms.filter((term) => !term.builtin && !used.has(term.id))}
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
