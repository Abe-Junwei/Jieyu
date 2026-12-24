import { materialFailure } from './materialDraft';
import { createDesktopClient, type AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { t, type Locale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetFormAttempt, AssetFormSource } from './desktopAssetFormDraft';

type Client = ReturnType<typeof createDesktopClient>;
export type AssetDetails = Awaited<ReturnType<Client['getProjectAsset']>>;

export function bindAssetFormUnload(
  host: DesktopReadHost,
  dirty: boolean,
  busy: boolean,
  unknown: boolean,
  setLeaving: (value: boolean) => void,
) {
  const unload = (event: BeforeUnloadEvent) => {
    if (dirty || busy || unknown) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', unload);
  const stop = host.onTextClose?.((token) => {
    if (dirty || busy || unknown) {
      if (!unknown && !busy) setLeaving(true);
      host.reportTextClose?.('stay', token);
    } else host.reportTextClose?.('saved', token);
  });
  return () => {
    window.removeEventListener('beforeunload', unload);
    stop?.();
  };
}

export async function submitAssetFormAttempt(
  client: Client,
  sessionId: string,
  saved: AssetFormAttempt,
) {
  return saved.kind === 'assets.import'
    ? client.importProjectAsset(sessionId, saved.payload, saved.operationId)
    : saved.kind === 'assets.reconnect'
      ? client.reconnectProjectAsset(sessionId, saved.payload, saved.operationId)
      : client.patchProjectAsset(sessionId, saved.payload, saved.operationId);
}

export type OnAssetSaved = (
  snapshot: AssetSnapshot,
  nextPreset?: string,
  reused?: boolean,
  continueImport?: boolean,
  refreshed?: boolean,
) => void;

export async function completeAssetFormSave(input: {
  sessionId: string;
  source: AssetFormSource;
  result: unknown;
  saved: AssetFormAttempt | null;
  nextPreset: string;
  continueImport?: boolean;
  onSaved?: OnAssetSaved | undefined;
  onClose: () => void;
  proceed?: (() => void) | undefined;
  returningToTranscript: boolean;
  current: () => boolean;
  locale: Locale;
  showToast: (
    message: string,
    variant?: 'success' | 'warning',
    autoDismissMs?: number,
    key?: string,
  ) => void;
}) {
  const refreshed = await emitDesktopDomainEvent({
    type: 'project.metadataSaved',
    sessionId: input.sessionId,
  });
  if (!input.current()) return;
  if (input.onSaved && input.source.kind === 'import')
    input.onSaved(
      input.result as AssetSnapshot,
      input.nextPreset,
      input.saved?.kind === 'assets.import' && input.saved.payload.choice.kind === 'reuse',
      input.continueImport,
      refreshed,
    );
  // The standalone import flow closes before starting the next system picker.
  if (!(
    input.onSaved &&
    input.source.kind === 'import' &&
    input.source.namingSession !== undefined
  ))
    input.onClose();
  input.proceed?.();
  // Embedded pickers present the committed record themselves; a global toast can cover their next action.
  if (
    (input.onSaved && input.source.kind === 'import') ||
    (input.returningToTranscript && refreshed)
  )
    return;
  const successKey =
    input.saved?.kind === 'assets.reconnect'
      ? 'app.assets.reconnected'
      : input.saved?.kind === 'assets.import' && input.saved.payload.choice.kind === 'reuse'
        ? 'app.assets.reused'
        : 'app.metadata.saved';
  input.showToast(
    t(input.locale, refreshed ? successKey : 'app.workspace.refreshAfterWrite'),
    refreshed ? 'success' : 'warning',
    refreshed ? undefined : 0,
    refreshed ? 'asset-form-success' : undefined,
  );
}

export async function inspectAssetFormAttempt(input: {
  client: Client;
  sessionId: string;
  source: AssetFormSource;
  snapshot: AssetDetails | null;
  saved: AssetFormAttempt;
  error?: unknown | undefined;
  locale: Locale;
  current: () => boolean;
  complete: (result: unknown) => Promise<void>;
  setUnknown: (value: boolean) => void;
  setFailed: (value: ReturnType<typeof materialFailure> | undefined) => void;
  setConflict: (value: AssetDetails | null) => void;
  clearAttempt: () => void;
  releaseCandidate: () => void;
}) {
  const result = await input.client.inspectAssetEdit(input.sessionId, {
    ...input.saved,
    kind: input.saved.kind === 'assets.reconnect' ? 'assets.import' : input.saved.kind,
  });
  if (!input.current()) return;
  if (result.status === 'committed') await input.complete(result.result);
  else if (result.status === 'not-submitted') {
    input.releaseCandidate();
    input.setUnknown(false);
    input.clearAttempt();
    input.setFailed(materialFailure(input.locale, input.error, 'app.assets.saveFailed'));
    if (input.source.kind === 'edit' && input.snapshot) {
      // The receipt already proves no write; a failed advisory refresh cannot make it unknown.
      const latest = await input.client
        .getProjectAsset(input.sessionId, input.source.assetId)
        .catch(() => null);
      if (
        input.current() &&
        latest !== null &&
        (latest.asset.metadata_revision !== input.snapshot.asset.metadata_revision ||
          latest.asset.lifecycle_generation !== input.snapshot.asset.lifecycle_generation)
      )
        input.setConflict(latest);
    }
  } else input.setUnknown(true);
}
