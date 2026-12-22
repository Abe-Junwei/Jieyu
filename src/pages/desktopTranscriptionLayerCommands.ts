import { featureFlags } from '../ai/config/featureFlags';
import { preferredMenuHost } from './desktopTranscriptionMenuContext';
import { t, tf, type Locale } from '../i18n';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import type { LayerMenuReasonKey } from './useDesktopTranscriptionLayerDragController';

export type LayerCommandId =
  'up' | 'down' | 'rename' | 'attach' | 'return' | 'hosts' | 'migrate' | 'delete' | 'metadata';

export interface LayerCommandItem {
  id: LayerCommandId;
  label: string;
  disabledReason?: string;
  danger?: boolean;
  ruleBefore?: boolean;
}

export interface LayerCommandSource {
  parentId?: string | null;
  id: string;
  name: Record<string, string>;
  contentType: string;
  modality?: string | undefined;
  tierType?: string;
  sortOrder?: number;
}

export interface LayerCommandLink {
  layerId: string;
  hostLayerId: string;
  isPreferred: boolean;
  sortOrder?: number;
}

export interface LayerCommandDrag {
  attachReason: (layerId: string) => LayerMenuReasonKey | null;
  returnReason: (layerId: string) => LayerMenuReasonKey | null;
  showReturn: (layerId: string) => boolean;
}

function hostOf(id: string, links: readonly LayerCommandLink[]): string | null {
  const preferred = links.find((link) => link.layerId === id && link.isPreferred);
  return (preferred ?? links.find((link) => link.layerId === id))?.hostLayerId ?? null;
}

function canMigrate(
  layer: LayerCommandSource,
  layers: readonly LayerCommandSource[],
  links: readonly LayerCommandLink[],
): boolean {
  const host = hostOf(layer.id, links);
  return layers.some(
    (item) =>
      item.id !== layer.id &&
      item.contentType === layer.contentType &&
      item.tierType === layer.tierType &&
      hostOf(item.id, links) === host,
  );
}

/** The next unused display name: the base word, then "base 2", "base 3", and so on. */
export function nextLayerName(
  base: string,
  layers: readonly { id: string; name: Record<string, string> }[],
  locale: Locale,
): string {
  const taken = new Set(layers.map((layer) => layerLabel(layer.name, locale, layer.id)));
  if (!taken.has(base)) return base;
  let count = 2;
  while (taken.has(`${base} ${count}`)) count += 1;
  return `${base} ${count}`;
}

/** Items that used to live on the context-column row menu, in that order. */
export function layerCommandItems(input: {
  locale: Locale;
  layerId: string;
  layers: readonly LayerCommandSource[];
  /** Deletion includes descendants outside the current view. */
  allLayers?: readonly LayerCommandSource[];
  links: readonly LayerCommandLink[];
  currentId: string | null;
  drag?: LayerCommandDrag;
  hosts: boolean;
}): LayerCommandItem[] {
  const layer = input.layers.find((item) => item.id === input.layerId);
  if (layer === undefined) return [];
  const host = hostOf(layer.id, input.links);
  const siblings = input.layers.filter((item) =>
    host === null
      ? !input.links.some((link) => link.layerId === item.id)
      : input.links.some(
          (link) => link.layerId === item.id && link.hostLayerId === host && link.isPreferred,
        ),
  );
  const rank = (item: LayerCommandSource) =>
    host === null
      ? (item.sortOrder ?? input.layers.indexOf(item))
      : (input.links.find((link) => link.layerId === item.id && link.hostLayerId === host)
          ?.sortOrder ?? input.layers.indexOf(item));
  siblings.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  const items: LayerCommandItem[] = [
    {
      id: 'up',
      label: t(input.locale, 'app.desktopTranscription.layerMoveUp'),
      ...(siblings[0]?.id === layer.id
        ? { disabledReason: t(input.locale, 'app.desktopTranscription.layerMoveFirst') }
        : {}),
    },
    {
      id: 'down',
      label: t(input.locale, 'app.desktopTranscription.layerMoveDown'),
      ...(siblings.at(-1)?.id === layer.id
        ? { disabledReason: t(input.locale, 'app.desktopTranscription.layerMoveLast') }
        : {}),
    },
    { id: 'rename', label: t(input.locale, 'app.desktopTranscription.layerRename') },
    ...(featureFlags.desktopLayerRecordsEnabled
      ? [
          {
            id: 'metadata' as const,
            label: t(input.locale, 'app.desktopTranscription.layerProperties'),
          },
        ]
      : []),
  ];
  if (input.drag !== undefined) {
    const reason = input.drag.attachReason(layer.id);
    const current = input.layers.find((item) => item.id === input.currentId);
    const attach: LayerCommandItem = {
      id: 'attach',
      label: current
        ? tf(input.locale, 'app.desktopTranscription.layerAttachNamed', {
            name: layerLabel(current.name, input.locale, current.id),
          })
        : t(input.locale, 'app.desktopTranscription.layerAttachCurrent'),
    };
    if (!(layer.tierType === 'time-aligned' && layer.contentType === 'transcription')) {
      if (reason !== null) attach.disabledReason = t(input.locale, reason);
      items.push(attach);
    }
    if (input.drag.showReturn(layer.id)) {
      const back = input.drag.returnReason(layer.id);
      const home: LayerCommandItem = {
        id: 'return',
        label: t(input.locale, 'app.desktopTranscription.layerReturnRoot'),
      };
      if (back !== null) home.disabledReason = t(input.locale, back);
      items.push(home);
    }
  }
  if (
    input.hosts &&
    layer.tierType === 'symbolic-association' &&
    layer.contentType === 'translation'
  ) {
    items.push({ id: 'hosts', label: t(input.locale, 'app.desktopTranscription.layerHostsMenu') });
  }
  const blocked =
    layerDeletionImpact(layer.id, input.allLayers ?? input.layers, input.links).dependents.length >
    0;
  const disabled = blocked
    ? { disabledReason: t(input.locale, 'app.desktopTranscription.orthographyDeleteBlocked') }
    : {};
  {
    items.push({
      ...disabled,
      ...(!canMigrate(layer, input.layers, input.links) && !blocked
        ? { disabledReason: t(input.locale, 'app.desktopTranscription.menuNoMigration') }
        : {}),
      id: 'migrate',
      label: t(input.locale, 'app.desktopTranscription.layerDeleteMigrate'),
    });
  }
  items.push({
    id: 'delete',
    ...(blocked
      ? { disabledReason: t(input.locale, 'app.desktopTranscription.layerDeleteSharedReason') }
      : {}),
    label: t(input.locale, 'app.desktopTranscription.layerDelete'),
    danger: true,
    ruleBefore: true,
  });
  return items;
}

export type LayerCreateKind = 'transcription' | 'translation' | 'orthography' | 'point';

export function layerCreateParams(input: {
  kind: LayerCreateKind;
  label: string;
  manuscriptId: string | null;
  currentLayerId: string | null;
  layers: readonly {
    id: string;
    key?: string;
    tierType?: string;
    contentType?: string;
    sortOrder?: number;
    languageId?: string | null;
  }[];
  links: readonly { layerId: string; hostLayerId: string; isPreferred?: boolean }[];
  deletedKeys: readonly string[];
}) {
  if (input.manuscriptId === null) throw new Error('manuscript is missing');
  if (input.kind === 'point') {
    const prefix = 'pt';
    const taken = new Set([
      ...input.deletedKeys,
      ...input.layers.flatMap((row) => (row.key === undefined ? [] : [row.key])),
    ]);
    let count = input.layers.length + 1;
    while (taken.has(`${prefix}-${count}`)) count += 1;
    return {
      manuscriptId: input.manuscriptId,
      key: `${prefix}-${count}`,
      name: { zh: input.label },
      tierType: 'time-aligned',
      contentType: 'point',
      sortOrder: Math.max(-1, ...input.layers.map((row) => row.sortOrder ?? 0)) + 1,
    };
  }
  const host = preferredMenuHost(input.layers, input.links, input.currentLayerId);
  if (input.kind !== 'transcription' && host === undefined)
    throw new Error('layer host is not a transcription layer');
  const prefix = input.kind === 'translation' ? 'tl' : 'tx';
  const taken = new Set([
    ...input.deletedKeys,
    ...input.layers.flatMap((row) => (row.key === undefined ? [] : [row.key])),
  ]);
  let count = input.layers.length + 1;
  while (taken.has(`${prefix}-${count}`)) count += 1;
  return {
    manuscriptId: input.manuscriptId,
    key: `${prefix}-${count}`,
    name: { zh: input.label },
    tierType: input.kind === 'transcription' ? 'time-aligned' : 'symbolic-association',
    contentType: input.kind === 'translation' ? 'translation' : 'transcription',
    sortOrder: Math.max(-1, ...input.layers.map((row) => row.sortOrder ?? 0)) + 1,
    ...(input.kind === 'orthography' && host?.languageId != null
      ? { languageId: host.languageId }
      : {}),
    ...(input.kind !== 'transcription' && host !== undefined
      ? { hosts: [{ hostLayerId: host.id, preferred: true }] }
      : {}),
  };
}

/** Match descendantIds across both parent and host edges, including shared children. */
export function layerDeletionImpact<
  T extends {
    id: string;
    parentId?: string | null;
    contentType?: string;
    tierType?: string | undefined;
    modality?: string | undefined;
  },
>(id: string, layers: readonly T[], links: readonly { layerId: string; hostLayerId: string }[]) {
  const children = new Map<string, Set<string>>();
  const add = (parent: string, child: string) => {
    const group = children.get(parent) ?? new Set<string>();
    group.add(child);
    children.set(parent, group);
  };
  for (const layer of layers) if (layer.parentId) add(layer.parentId, layer.id);
  for (const link of links) add(link.hostLayerId, link.layerId);
  const affected = new Set([id]);
  for (const parent of affected)
    for (const child of children.get(parent) ?? []) affected.add(child);
  const linked = new Set(
    links.filter((link) => affected.has(link.hostLayerId)).map((link) => link.layerId),
  );
  const dependents = layers.filter(
    (layer) =>
      layer.id !== id &&
      linked.has(layer.id) &&
      layer.contentType === 'transcription' &&
      layer.tierType === 'symbolic-association' &&
      layer.modality !== 'audio',
  );
  return { childrenCount: affected.size - 1, dependents };
}

export interface HostsInput {
  layerId: string;
  hostLayerIds: string[];
  preferredHostLayerId: string;
  linkType: 'direct' | 'free' | 'literal' | 'pedagogical';
}

export interface HostsPreview {
  layerId: string;
  removed: Array<{ hostLayerId: string; texts: number; drafts: number }>;
  blocked: boolean;
}

export function layerErrorText(locale: Parameters<typeof t>[0], message: string): string {
  if (message.includes('layer working language is missing'))
    return t(locale, 'app.desktopTranscription.layerWorkingLanguageMissing');
  if (message.includes('layer object language is missing'))
    return t(locale, 'app.desktopTranscription.layerObjectLanguageMissing');
  if (message.includes('default language is not a layer member'))
    return t(locale, 'app.desktopTranscription.layerLanguageNotMember');
  if (message.includes('layer language is missing'))
    return t(locale, 'app.desktopTranscription.layerLanguageMissing');
  if (message.includes('recording pair already exists'))
    return t(locale, 'app.desktopTranscription.recordingPairExists');
  if (message.includes('layer bridge does not match its orthography'))
    return t(locale, 'app.desktopTranscription.layerBridgeMismatch');
  if (message.includes('layer has orthography dependents'))
    return t(locale, 'app.desktopTranscription.orthographyDeleteBlocked');
  if (message.includes('orthography layer requires one host'))
    return t(locale, 'app.desktopTranscription.layerHostsRefused');
  if (message.includes('layer text conflicts')) {
    return t(locale, 'app.desktopTranscription.layerTextConflict');
  }
  if (message.includes('layer units conflict')) {
    return t(locale, 'app.desktopTranscription.layerUnitsConflict');
  }
  if (message.includes('layer host still has texts')) {
    return t(locale, 'app.desktopTranscription.layerHostsBlocked');
  }
  if (message.includes('unit text stays on its layer')) {
    return t(locale, 'app.desktopTranscription.layerTextStays');
  }
  if (message.includes('layer is already first'))
    return t(locale, 'app.desktopTranscription.layerMoveFirst');
  if (message.includes('layer is already last'))
    return t(locale, 'app.desktopTranscription.layerMoveLast');
  if (message.includes('layer cannot leave its host')) {
    return t(locale, 'app.desktopTranscription.layerHostsRefused');
  }
  if (message.includes('layer host would form a cycle')) {
    return t(locale, 'app.desktopTranscription.layerHostsCycle');
  }
  if (
    message.includes('layer cannot change hosts') ||
    message.includes('layer host is not a transcription layer')
  ) {
    return t(locale, 'app.desktopTranscription.layerHostsRefused');
  }
  return t(locale, 'app.desktopTranscription.layerActionFailed');
}

/** Workspace actions already handled by the layer controller bypass row command dispatch. */
export function runWorkspaceLayerCommand(
  layerId: string,
  command: LayerCommandId,
  actions: {
    editMetadata: (id: string) => void;
    move: (id: string, direction: 'up' | 'down') => void;
    drag: { attachToCurrent: (id: string) => void; returnToRoot: (id: string) => void };
  },
  leave: (go: () => void) => void,
  dispatch: (
    action: Exclude<LayerCommandId, 'metadata' | 'up' | 'down' | 'attach' | 'return'>,
  ) => void,
): void {
  if (command === 'metadata') leave(() => actions.editMetadata(layerId));
  else if (command === 'up' || command === 'down') actions.move(layerId, command);
  else if (command === 'attach') actions.drag.attachToCurrent(layerId);
  else if (command === 'return') actions.drag.returnToRoot(layerId);
  else dispatch(command);
}
