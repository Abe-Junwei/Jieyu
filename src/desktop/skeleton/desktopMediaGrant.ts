import { randomUUID } from 'node:crypto';

type Grant = {
  sessionId: string;
  filePath: string;
  waveformDurationSec: number | null;
  validate?: () => boolean;
};

const grants = new Map<string, Grant>();
let bound: string | undefined;

export function bindDesktopMediaSession(sessionId: string): void {
  if (bound === sessionId) return;
  bound = sessionId;
  grants.clear();
}

export function releaseDesktopMediaSession(sessionId: string): void {
  if (bound !== sessionId) return;
  bound = undefined;
  grants.clear();
}

export function grantDesktopMedia(
  sessionId: string,
  filePath: string,
  waveformDurationSec?: number | null,
): string {
  if (bound !== sessionId) throw new Error('project session expired');
  // Same file keeps one token so re-reads after a save do not change the media URL and reload the waveform.
  for (const [existing, grant] of grants) {
    if (grant.validate !== undefined || grant.filePath !== filePath) continue;
    if (waveformDurationSec !== undefined) grant.waveformDurationSec = waveformDurationSec;
    return existing;
  }
  const token = randomUUID();
  grants.set(token, { sessionId, filePath, waveformDurationSec: waveformDurationSec ?? null });
  return token;
}

export function resolveDesktopMedia(token: string): string | null {
  const grant = grants.get(token);
  if (!grant || grant.sessionId !== bound) return null;
  if (grant.validate !== undefined && !grant.validate()) {
    grants.delete(token);
    return null;
  }
  return grant.filePath;
}

export function desktopWaveformDuration(token: string): number | null {
  const grant = grants.get(token);
  return grant && grant.sessionId === bound ? grant.waveformDurationSec : null;
}

export function resetDesktopMediaGrants(): void {
  bound = undefined;
  grants.clear();
}

export function grantDesktopMediaPreview(
  sessionId: string,
  filePath: string,
  validate: () => boolean,
): string {
  if (bound !== sessionId) throw new Error('project session expired');
  const token = randomUUID();
  grants.set(token, { sessionId, filePath, waveformDurationSec: null, validate });
  return token;
}
export function revokeDesktopMediaToken(sessionId: string, token: string): void {
  if (grants.get(token)?.sessionId === sessionId) grants.delete(token);
}
