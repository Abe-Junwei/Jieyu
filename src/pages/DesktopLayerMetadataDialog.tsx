import { DesktopTabs } from '../components/ui/DesktopTabs';
import { DesktopLayerLanguageMembers } from './DesktopLayerLanguageMembers';
import { featureFlags } from '../ai/config/featureFlags';
import { useId, useState } from 'react';
import { FormField } from '../components/ui/FormField';
import { useQuery } from '@tanstack/react-query';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, type DictKey, type Locale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  LayerMetadataPatch,
  LayerMetadataView,
  previewLayerMetadata,
} from '../app/desktopProjectReadPageAccess';
import type {
  ProjectBridge,
  ProjectLanguage,
  ProjectOrthography,
} from '../app/desktopProjectReadPageAccess';
import type { LayerHostInput } from '../app/desktopProjectReadPageAccess';
import { layerLabel } from './DesktopTranscriptionLayerRows';

const key = (name: string) => `app.desktopTranscription.${name}` as DictKey;

const modalityKeys: Readonly<Record<string, DictKey>> = {
  text: 'app.desktopTranscription.layerMode.text',
  audio: 'app.desktopTranscription.layerMode.audio',
};
const tierKeys: Readonly<Record<string, DictKey>> = {
  'time-aligned': 'app.desktopTranscription.layerTier.timeAligned',
  'time-subdivision': 'app.desktopTranscription.layerTier.timeSubdivision',
  'symbolic-subdivision': 'app.desktopTranscription.layerTier.symbolicSubdivision',
  'symbolic-association': 'app.desktopTranscription.layerTier.symbolicAssociation',
};

function layerValueLabel(locale: Locale, keys: Readonly<Record<string, DictKey>>, value: string) {
  const label = keys[value];
  return label ? t(locale, label) : value;
}

export function DesktopLayerMetadataDialog(props: {
  locale: Locale;
  sessionId: string;
  view: LayerMetadataView;
  call: NonNullable<DesktopReadHost['desktopCall']>;
  onClose: () => void;
  preview: ReturnType<typeof previewLayerMetadata> | null;
  busy: boolean;
  pending: boolean;
  error: DictKey | null;
  onResetPreview: () => void;
  onSubmit: (patch: LayerMetadataPatch, structural: boolean) => void;
}) {
  const { call, sessionId, locale, view, preview, busy, pending, error } = props;
  const original = view.metadata;
  const [patch, setPatch] = useState<LayerMetadataPatch>({});
  const [tab, setTab] = useState('layerGeneral');
  const languageId = patch.languageId === undefined ? original.languageId : patch.languageId;
  const languageLabel = (id: string) =>
    layerLabel(catalog.data?.find((row) => row.id === id)?.name ?? {}, locale, id);
  const catalog = useQuery({
    queryKey: ['layerMetadataCatalog', sessionId],
    queryFn: async () => (await call(sessionId, 'catalog.listLanguages', {})) as ProjectLanguage[],
  });
  const orthographies = useQuery({
    queryKey: ['layerMetadataOrthographies', sessionId, languageId],
    enabled: languageId !== null,
    queryFn: async () =>
      (await call(sessionId, 'orthographies.list', { languageId })) as ProjectOrthography[],
  });
  const bridges = useQuery({
    queryKey: ['layerMetadataBridges', sessionId],
    enabled: tab === 'layerInterop',
    queryFn: async () => (await call(sessionId, 'bridges.list', {})) as ProjectBridge[],
  });
  const languageRows = view.varieties.filter((row) => row.languageId === languageId);
  const candidateRole = patch.varietyRole === undefined ? original.varietyRole : patch.varietyRole;
  const role =
    candidateRole ??
    languageRows.find(
      (row) => row.role === (original.contentType === 'transcription' ? 'object' : 'working'),
    )?.role ??
    languageRows[0]?.role ??
    null;
  const varietyList = languageRows.find((row) => row.role === role);
  const currentOrthography =
    patch.orthographyId === undefined
      ? ((patch.languages ?? view.members).find((row) => row.languageId === languageId)
          ?.orthographyId ?? null)
      : patch.orthographyId;
  const hostCandidates = view.availableLayers.filter(
    (row) =>
      row.id !== original.id &&
      row.contentType === 'transcription' &&
      row.tierType === 'time-aligned',
  );
  const currentHosts =
    patch.hosts ??
    view.hosts.map(({ hostLayerId, linkType, isPreferred }) => ({
      hostLayerId,
      linkType,
      preferred: isPreferred,
    }));
  const currentTier = patch.tierType ?? original.tierType;
  const structuralTiers = new Set([original.tierType]);
  if (
    original.contentType === 'transcription' &&
    original.parentId === null &&
    !original.isDefault
  ) {
    structuralTiers.add('time-aligned');
    if (hostCandidates.length > 0) structuralTiers.add('symbolic-association');
  }
  const structural = ['modality', 'tierType', 'parentId', 'hosts'].some((field) =>
    Object.hasOwn(patch, field),
  );
  const label = (name: string) => t(locale, key(name));
  const update = (change: LayerMetadataPatch) => {
    const next = { ...patch, ...change };
    if (change.languages !== undefined) delete next.orthographyId;
    setPatch(next);
    props.onResetPreview();
  };
  function setHosts(next: LayerHostInput[]) {
    if (currentHosts.length === 0 && next.length === 1) next[0] = { ...next[0]!, preferred: true };
    update({ hosts: next });
  }
  const fieldId = useId();
  function pick(
    name: string,
    current: string | null,
    options: { id: string; label: string }[],
    change: (value: string) => void,
    empty = true,
    hint?: string,
  ) {
    const id = `${fieldId}-${name}`;
    return (
      <FormField
        key={name}
        label={label(name)}
        htmlFor={id}
        hint={hint ? <span id={`${id}-hint`}>{hint}</span> : undefined}
      >
        <select
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="desktop-tx-layer-properties-select"
          value={current ?? ''}
          onChange={(event) => change(event.target.value)}
        >
          {empty ? <option value="">{label('layerVarietyUnset')}</option> : null}
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </FormField>
    );
  }
  const localeKey = locale === 'zh-CN' ? 'zh' : 'en';
  const labels = (values: readonly string[], keys: Readonly<Record<string, DictKey>>) =>
    values.map((id) => ({ id, label: layerValueLabel(locale, keys, id) }));
  const nameOfLayer = (id: string | null) =>
    id === null
      ? label('layerVarietyUnset')
      : layerLabel(view.availableLayers.find((item) => item.id === id)?.name ?? {}, locale, id);
  return (
    <ModalPanel
      isOpen
      title={label('layerProperties')}
      onClose={props.onClose}
      closeDisabled={busy || pending}
      className="desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form desktop-tx-record-form desktop-tx-layer-properties-form"
      footer={
        <>
          <PanelButton
            onClick={preview ? props.onResetPreview : props.onClose}
            disabled={busy || pending}
          >
            {label(preview ? 'layerPreviewBack' : 'cancel')}
          </PanelButton>
          <PanelButton
            onClick={() => props.onSubmit(patch, structural)}
            variant="primary"
            disabled={
              busy ||
              preview?.blocked === true ||
              (currentHosts.length > 0 && !currentHosts.some((item) => item.preferred)) ||
              Object.keys(patch).length === 0
            }
          >
            {label(
              pending ? 'checkRecordSave' : structural && !preview ? 'layerPreview' : 'saveRecord',
            )}
          </PanelButton>
        </>
      }
    >
      <p className="desktop-tx-layer-properties-name">
        {layerLabel(original.name, locale, original.id)}
      </p>
      <fieldset disabled={busy || pending}>
        {preview ? (
          <>
            <p role="status">
              {label(
                preview.blocked
                  ? preview.removedHosts.some((host) => host.texts > 0 || host.drafts > 0)
                    ? 'layerPreviewHostsBlocked'
                    : 'layerPreviewStructureBlocked'
                  : 'layerPreviewReady',
              )}
            </p>
            <LayerStructureChanges preview={preview} locale={locale} nameOfLayer={nameOfLayer} />
            <p>{tf(locale, key('layerPreviewUses'), { count: preview.used })}</p>
            {preview.removedHosts.map((host) => (
              <p key={host.hostLayerId}>
                {nameOfLayer(host.hostLayerId)}
                {' · '}
                {tf(locale, key('layerPreviewHostUses'), {
                  texts: host.texts,
                  drafts: host.drafts,
                })}
              </p>
            ))}
          </>
        ) : (
          <>
            <DesktopTabs
              prefix="layer-properties"
              appearance="underline"
              label={label('layerProperties')}
              value={tab}
              onChange={setTab}
              items={['layerGeneral', 'layerStructure', 'layerInterop'].map((id) => ({
                id,
                label: label(id),
              }))}
            />
            <div
              className="desktop-tx-record-fields"
              role="tabpanel"
              id={`layer-properties-${tab}`}
              aria-labelledby={`layer-properties-${tab}-tab`}
            >
              {tab === 'layerGeneral' ? (
                <>
                  <FormField label={label('layerRename')}>
                    <input
                      value={patch.name?.[localeKey] ?? layerLabel(original.name, locale, '')}
                      onChange={(e) => update({ name: { [localeKey]: e.target.value } })}
                    />
                  </FormField>
                  {pick(
                    'layerDefaultLanguage',
                    languageId,
                    (patch.languages ?? view.members).map(({ languageId: id }) => ({
                      id,
                      label: languageLabel(id),
                    })),
                    (id) =>
                      update({
                        languageId: id || null,
                        dialect: null,
                        vernacular: null,
                        varietyRole: null,
                        bridgeId: null,
                      }),
                    original.contentType === 'point' || original.modality === 'audio',
                  )}
                  {featureFlags.desktopTextLanguagesEnabled || view.members.length > 1 ? (
                    <DesktopLayerLanguageMembers
                      locale={locale}
                      sessionId={sessionId}
                      call={call}
                      members={patch.languages ?? view.members}
                      catalog={catalog.data ?? []}
                      inUse={view.languageUses}
                      locations={view.languageUseLocations}
                      manuscriptId={original.manuscriptId}
                      layerId={original.id}
                      onLocate={props.onClose}
                      defaultId={languageId}
                      allowAdd={featureFlags.desktopTextLanguagesEnabled}
                      onChange={(languages) => update({ languages, bridgeId: null })}
                    />
                  ) : (
                    pick(
                      'layerOrthography',
                      currentOrthography,
                      (orthographies.data ?? []).map((row) => ({
                        id: row.id,
                        label: layerLabel(row.name, locale, row.id),
                      })),
                      (id) => update({ orthographyId: id || null, bridgeId: null }),
                    )
                  )}
                  {languageRows.length > 1
                    ? pick(
                        'layerSource',
                        role,
                        languageRows.map((row) => ({
                          id: row.role,
                          label: label(
                            row.role === 'object'
                              ? 'layerVarietyRoleObject'
                              : 'layerVarietyRoleWorking',
                          ),
                        })),
                        (id) =>
                          update({
                            varietyRole: id as 'object' | 'working',
                            dialect: null,
                            vernacular: null,
                          }),
                        false,
                      )
                    : null}
                  {(['dialect', 'vernacular'] as const).map((field) => {
                    const list =
                      field === 'dialect' ? varietyList?.dialects : varietyList?.vernaculars;
                    return pick(
                      field === 'dialect' ? 'layerDialect' : 'layerVernacular',
                      patch[field] === undefined ? original[field] : patch[field],
                      (list ?? []).map((name) => ({ id: name, label: name })),
                      (value) => update({ [field]: value || null, varietyRole: role }),
                      true,
                      list?.length
                        ? undefined
                        : label(field === 'dialect' ? 'layerNoDialects' : 'layerNoVernaculars'),
                    );
                  })}
                  {original.contentType === 'transcription' &&
                  original.tierType === 'time-aligned' &&
                  original.modality !== 'audio' &&
                  view.hosts.length === 0 ? (
                    <label className="panel-checkbox">
                      <input
                        type="checkbox"
                        checked={patch.isDefault ?? original.isDefault}
                        onChange={(e) => update({ isDefault: e.target.checked })}
                      />
                      {label('layerDefaultTranscription')}
                    </label>
                  ) : null}
                </>
              ) : tab === 'layerStructure' ? (
                <>
                  {pick(
                    'layerModality',
                    patch.modality ?? original.modality,
                    labels(
                      original.contentType === 'point' || original.isDefault
                        ? [original.modality]
                        : ['text', 'audio'],
                      modalityKeys,
                    ),
                    (value) =>
                      update({ modality: value as NonNullable<LayerMetadataPatch['modality']> }),
                    false,
                  )}
                  {pick(
                    'layerConstraint',
                    currentTier,
                    labels([...structuralTiers], tierKeys),
                    (value) =>
                      update({ tierType: value as NonNullable<LayerMetadataPatch['tierType']> }),
                    false,
                  )}
                  {currentTier !== 'time-aligned' &&
                    currentHosts.length === 0 &&
                    pick(
                      'layerParent',
                      patch.parentId === undefined ? original.parentId : patch.parentId,
                      view.availableLayers
                        .filter((item) => {
                          let candidate = item;
                          while (candidate.parentId !== null) {
                            const parent = view.availableLayers.find(
                              (row) => row.id === candidate.parentId,
                            );
                            if (!parent) break;
                            if (parent.id === original.id) return false;
                            candidate = parent;
                          }
                          return item.id !== original.id;
                        })
                        .map((item) => ({
                          id: item.id,
                          label: layerLabel(item.name, locale, item.id),
                        })),
                      (value) => update({ parentId: value || null }),
                    )}
                  {(patch.tierType ?? original.tierType) === 'symbolic-association' ||
                  currentHosts.length > 0 ? (
                    <fieldset>
                      <legend>{label('layerHostsHost')}</legend>
                      {hostCandidates.map((candidate) => {
                        const selected = currentHosts.find(
                          (row) => row.hostLayerId === candidate.id,
                        );
                        return (
                          <div key={candidate.id}>
                            <label className="panel-checkbox">
                              <input
                                type="checkbox"
                                checked={!!selected}
                                onChange={(e) =>
                                  setHosts(
                                    e.target.checked
                                      ? [
                                          ...currentHosts,
                                          {
                                            hostLayerId: candidate.id,
                                            linkType: 'free',
                                            preferred: false,
                                          },
                                        ]
                                      : currentHosts.filter(
                                          (row) => row.hostLayerId !== candidate.id,
                                        ),
                                  )
                                }
                              />
                              {layerLabel(candidate.name, locale, candidate.id)}
                            </label>
                            {selected ? (
                              <>
                                <label className="panel-radio">
                                  <input
                                    type="radio"
                                    name="layer-preferred-host"
                                    checked={selected.preferred === true}
                                    onChange={() =>
                                      setHosts(
                                        currentHosts.map((row) => ({
                                          ...row,
                                          preferred: row.hostLayerId === candidate.id,
                                        })),
                                      )
                                    }
                                  />
                                  {label('layerHostsPreferred')}
                                </label>
                                {pick(
                                  'layerHostsLinkType',
                                  selected.linkType ?? 'free',
                                  ['direct', 'free', 'literal', 'pedagogical'].map((id) => ({
                                    id,
                                    label: label('layerHosts' + id[0]!.toUpperCase() + id.slice(1)),
                                  })),
                                  (id) =>
                                    setHosts(
                                      currentHosts.map((row) =>
                                        row.hostLayerId === candidate.id
                                          ? {
                                              ...row,
                                              linkType: id as NonNullable<
                                                LayerHostInput['linkType']
                                              >,
                                            }
                                          : row,
                                      ),
                                    ),
                                  false,
                                )}
                              </>
                            ) : null}
                          </div>
                        );
                      })}
                    </fieldset>
                  ) : null}
                </>
              ) : (
                pick(
                  'layerBridge',
                  patch.bridgeId === undefined ? original.bridgeId : patch.bridgeId,
                  (bridges.data ?? [])
                    .filter((row) => row.sourceOrthographyId === currentOrthography)
                    .map((row) => ({
                      id: row.id,
                      label: layerLabel(
                        orthographies.data?.find((item) => item.id === row.targetOrthographyId)
                          ?.name ?? {},
                        locale,
                        row.id,
                      ),
                    })),
                  (id) => update({ bridgeId: id || null }),
                )
              )}
            </div>{' '}
          </>
        )}
      </fieldset>
      {error ? <p role="alert">{t(locale, error)}</p> : null}
    </ModalPanel>
  );
}

function LayerStructureChanges({
  preview: { before, after },
  locale,
  nameOfLayer,
}: {
  preview: ReturnType<typeof previewLayerMetadata>;
  locale: Locale;
  nameOfLayer: (id: string | null) => string;
}) {
  const label = (name: string) => t(locale, key(name));
  const linkLabel = (type: LayerHostInput['linkType']) =>
    type ? label('layerHosts' + type[0]!.toUpperCase() + type.slice(1)) : '';
  const preferred = (hosts: typeof after.hosts) =>
    hosts.find((host) => host.preferred)?.hostLayerId ?? null;
  const changes = [
    ['layerParent', before.parentId, after.parentId, nameOfLayer],
    [
      'layerConstraint',
      before.tierType,
      after.tierType,
      (value: string | null) => layerValueLabel(locale, tierKeys, value ?? ''),
    ],
    [
      'layerModality',
      before.modality,
      after.modality,
      (value: string | null) => layerValueLabel(locale, modalityKeys, value ?? ''),
    ],
    ['layerHostsPreferred', preferred(before.hosts), preferred(after.hosts), nameOfLayer],
  ] as const;
  const changed = changes.filter(([, previous, next]) => previous !== next);
  const related = new Set([...before.hosts, ...after.hosts].map(({ hostLayerId }) => hostLayerId));
  return (
    <ul>
      {changed.map(([field, previous, next, format]) => (
        <li key={field}>
          {label(field)} · {format(previous)} → {format(next)}
        </li>
      ))}
      {[...related].map((id) => {
        const previous = before.hosts.find((host) => host.hostLayerId === id);
        const next = after.hosts.find((host) => host.hostLayerId === id);
        if (previous?.linkType === next?.linkType) return null;
        return (
          <li key={id}>
            {label('layerHostsHost')} · {nameOfLayer(id)} ·{' '}
            {previous ? linkLabel(previous.linkType) : label('layerVarietyUnset')} →{' '}
            {next ? linkLabel(next.linkType) : label('layerVarietyUnset')}
          </li>
        );
      })}
    </ul>
  );
}
