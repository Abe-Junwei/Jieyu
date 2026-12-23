import { randomUUID } from 'node:crypto';
import path from 'node:path';

export type ExchangePathPurpose = 'import' | 'import-roles' | 'export';

type Grant = {
  sessionId: string;
  file: string;
  purpose: ExchangePathPurpose;
  sourceDigest?: string;
};

const grants = new Map<string, Grant>();

/** Store a dialog-chosen path. Renderer receives only the grant id. */
export function grantExchangePath(
  sessionId: string,
  file: string,
  purpose: ExchangePathPurpose,
): string {
  const id = randomUUID();
  grants.set(id, { sessionId, file: path.resolve(file), purpose });
  return id;
}

/** One-shot consume: path is valid only for this sessionId + purpose. */
export function consumeExchangePath(
  sessionId: string,
  grantId: string,
  purpose: ExchangePathPurpose,
): string {
  const file = previewExchangePath(sessionId, grantId, purpose);
  grants.delete(grantId);
  return file;
}

/** Inspect a dialog capability without consuming it. Commit checks it again. */
export function previewExchangePath(
  sessionId: string,
  grantId: string,
  purpose: ExchangePathPurpose,
): string {
  const grant = grants.get(grantId);
  if (!grant || grant.sessionId !== sessionId || grant.purpose !== purpose) {
    throw new Error('exchange path is not granted');
  }
  return grant.file;
}

export function resetExchangePathGrants(): void {
  grants.clear();
}

/** Forget an unused capability, without touching its file. */
export function releaseExchangePath(
  sessionId: string,
  grantId: string,
  purpose: ExchangePathPurpose,
): void {
  const grant = grants.get(grantId);
  if (grant?.sessionId === sessionId && grant.purpose === purpose) grants.delete(grantId);
}

// Keep source identity for the lifetime of this one-shot capability. No path,
// contents, or authorization are transferred to the renderer by this binding.
export function checkImportSource(sessionId: string, grantId: string, digest: string) {
  const grant = grants.get(grantId);
  if (!grant || grant.sessionId !== sessionId || grant.purpose !== 'import')
    throw Error('exchange path is not granted');
  if (grant.sourceDigest !== undefined && grant.sourceDigest !== digest)
    throw Error('import source changed');
  grant.sourceDigest = digest;
}
