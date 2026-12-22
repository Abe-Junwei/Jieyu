import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { ConversionOptions, ConversionResult } from '../types/orthographyConversion';
import { t, tf, useLocale } from '../i18n';
import { ConversionDialog } from './ConversionDialog';

type Context = {
  sessionId: string | null;
  manuscriptId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  beforeMetadata?: (open: () => void) => void;
  onLayerMoved?: (id: string, hostIds: readonly string[]) => void;
  layers: readonly { id: string; name?: Record<string, string> }[] | undefined;
  refresh: () => Promise<unknown>;
};

export function useConversion(latest: RefObject<Context>) {
  const toast = useToast(),
    locale = useLocale();
  const sequence = useRef<symbol | null>(null);
  const [request, set] = useState<{
    sessionId: string;
    manuscriptId: string;
    inputLayerId: string;
    options: ConversionOptions;
  } | null>(null);
  const { sessionId, manuscriptId, desktopCall, layers } = latest.current;
  useEffect(() => {
    set(null);
    return () => {
      sequence.current = null;
    };
  }, [sessionId, manuscriptId]);
  const open = useCallback(
    (inputLayerId: string) => {
      const load = async () => {
        const { sessionId, manuscriptId, desktopCall } = latest.current;
        if (!sessionId || !manuscriptId || !desktopCall) return;
        const token = Symbol();
        sequence.current = token;
        try {
          const options = await createDesktopClient({ desktopCall }).loadConversion(sessionId, {
            inputLayerId,
          });
          if (token === sequence.current) set({ sessionId, manuscriptId, inputLayerId, options });
        } catch {
          if (token === sequence.current)
            toast.showToast(t(locale, 'app.conversion.loadError'), 'error');
        }
      };
      if (latest.current.beforeMetadata) latest.current.beforeMetadata(() => void load());
      else void load();
    },
    [latest, locale, toast],
  );
  return useMemo(() => {
    const finish = async (result: ConversionResult, name: string, hostId: string) => {
      if (!request) return;
      const token = sequence.current;
      set(null);
      try {
        await latest.current.refresh();
      } catch {
        if (token === sequence.current)
          toast.showToast(t(locale, 'app.desktopTranscription.commandRefreshFailed'), 'error');
        return;
      }
      if (token !== sequence.current) return;
      latest.current.onLayerMoved?.(result.undone ? request.inputLayerId : result.layerId, [
        hostId,
      ]);
      if (result.undone) toast.showToast(t(locale, 'app.conversion.undone'), 'info', 4000);
      else toast.showToast(tf(locale, 'app.conversion.success', { name }), 'success', 4000);
    };
    return {
      open: featureFlags.desktopOrthographyConversionEnabled ? open : undefined,
      dialog:
        request &&
        desktopCall &&
        sessionId === request.sessionId &&
        manuscriptId === request.manuscriptId ? (
          <ConversionDialog
            {...request}
            call={desktopCall}
            layers={layers ?? []}
            close={() => set(null)}
            finish={finish}
          />
        ) : null,
    };
  }, [request, desktopCall, sessionId, manuscriptId, layers, latest, open, toast, locale]);
}
