import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { viewFailure } from './desktopTranscriptionViewHost';
import type { useToast } from '../contexts/ToastContext';
import type { UnitSelfCertainty } from '../utils/unitSelfCertainty';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, type Locale } from '../i18n';

interface CertaintyScope {
  sessionId: string | null;
  manuscriptId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  locale: Locale;
  refresh: () => Promise<unknown>;
}

export async function setScopedUnitCertainty(
  current: () => CertaintyScope,
  sessionId: string | null,
  manuscriptId: string | null,
  showToast: ReturnType<typeof useToast>['showToast'],
  unitIds: readonly string[],
  textLayerId: string,
  value: UnitSelfCertainty | null,
) {
  const now = current();
  if (
    !now.sessionId ||
    !now.desktopCall ||
    now.sessionId !== sessionId ||
    now.manuscriptId !== manuscriptId ||
    unitIds.length === 0
  )
    return;
  try {
    await createDesktopClient({ desktopCall: now.desktopCall }).setUnitCertainty(now.sessionId, {
      unitIds: [...unitIds],
      textLayerId,
      value,
    });
    if (current().sessionId === now.sessionId && current().manuscriptId === now.manuscriptId)
      await current().refresh();
  } catch (error) {
    showToast(
      viewFailure(error, t(now.locale, 'app.desktopTranscription.layerActionFailed')),
      'error',
    );
  }
}
