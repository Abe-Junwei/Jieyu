import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { DesktopProjectRead, UntimedCreateInput } from '../app/desktopProjectReadPageAccess';
import type { Locale } from '../i18n';
type Call = (sessionId: string, method: string, args: unknown) => Promise<unknown>;
type InsertOffer = {
  single: boolean;
  input: Omit<UntimedCreateInput, 'texts'>;
  afterLabel: string;
  key: string;
  sessionId: string;
};
export type UntimedCommandOffer =
  | (InsertOffer & { kind: 'paste' })
  | (InsertOffer & { kind: 'add' })
  | { kind: 'new'; key: string; sessionId: string | null; mode: 'none' | 'import' };
export interface UntimedCommandInput {
  locale: Locale;
  creationHost?: DesktopReadHost | undefined;
  sessionId: string | null;
  model: DesktopProjectRead | null;
  desktopCall: Call | undefined;
  selectedIds: readonly string[];
  revision: number;
  filterActive?: boolean;
  hasAudio?: boolean;
  textWorkflow?: boolean;
  attachRecording?: () => void;
  detachRecording?: () => void;
  adoptSession?: (sessionId: string) => void;
  refresh: () => Promise<unknown>;
  leave: (go: () => void) => void;
  restoreAll: () => void;
  prepareText: () => Promise<boolean>;
  textBasis?: (
    unitId: string,
  ) => import('../app/desktopProjectReadPageAccess').UnitTextBasis | undefined;
  committedText: () => void;
  selectManuscript: (id: string, sessionId?: string) => void;
}

export function untimedScopeKey(seen: UntimedCommandInput): string {
  return `${seen.sessionId}/${seen.model?.manuscriptId}/${seen.model?.layerId}/${seen.revision}/${JSON.stringify(seen.selectedIds)}`;
}

/** An independently selected subdivision owns insertion; associated rows share the host identity. */
export function untimedCommandLayer(seen: UntimedCommandInput) {
  const selected = new Set(seen.selectedIds);
  const owners = seen.model?.layers.filter(
    (layer) =>
      ['time-aligned', 'time-subdivision'].includes(layer.tierType) &&
      layer.units.some((unit) => selected.has(unit.id)),
  );
  if (selected.size > 0)
    return owners?.length === 1 &&
      [...selected].every((id) => owners[0]!.units.some((unit) => unit.id === id))
      ? owners[0]
      : undefined;
  return seen.model?.layers.find((layer) => layer.id === seen.model?.layerId);
}

export function desktopManuscriptWorkflow(model: DesktopProjectRead | null) {
  const hasAudio = (model?.audioUrl ?? null) !== null;
  const manuscript = model?.manuscripts.find((item) => item.id === model.manuscriptId);
  const recordingLinked = manuscript ? manuscript.mediaId !== null : hasAudio;
  const textWorkflow = !recordingLinked || manuscript?.textOrigin === true;
  return {
    hasAudio,
    recordingLinked,
    textWorkflow,
    canUnlinkRecording: recordingLinked && textWorkflow,
  };
}
