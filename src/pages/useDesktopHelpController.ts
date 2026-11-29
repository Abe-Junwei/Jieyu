import { useCallback, useEffect, useRef, useState } from 'react';
import { HELP_CONTENT_MISSING, HELP_TOPIC_UNKNOWN } from '../desktop/helpErrors';
import { t, type Locale } from '../i18n';
import { measureHelpHost, setHelpActive, useHelpActive, type HelpBounds } from './helpViewState';

type HelpHost = {
  openHelp(topic: string, theme: 'light' | 'dark', bounds: HelpBounds): Promise<void>;
  closeHelp?(): void;
};

function helpFailureKey(cause: unknown) {
  // IPC rejections arrive as "Error invoking remote method …: Error: <code>".
  const message = cause instanceof Error ? cause.message : '';
  if (message.includes(HELP_CONTENT_MISSING)) return 'app.help.missing' as const;
  if (message.includes(HELP_TOPIC_UNKNOWN)) return 'app.help.topicMissing' as const;
  return 'app.help.failed' as const;
}

export function useDesktopHelpController(locale: Locale) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  const inFlight = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const open = useCallback(
    async (topic: string) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setOpening(true);
      setError(null);
      try {
        const host = (globalThis as { jieyuDesktop?: HelpHost }).jieyuDesktop;
        if (!host?.openHelp) throw new Error('Help bridge unavailable');
        const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        const bounds = measureHelpHost();
        if (!bounds) throw new Error('Help host area unavailable');
        await host.openHelp(topic, theme, bounds);
        setHelpActive(true);
      } catch (cause) {
        if (mounted.current) setError(t(locale, helpFailureKey(cause)));
      } finally {
        inFlight.current = false;
        if (mounted.current) setOpening(false);
      }
    },
    [locale],
  );
  const close = useCallback(() => {
    (globalThis as { jieyuDesktop?: HelpHost }).jieyuDesktop?.closeHelp?.();
    setHelpActive(false);
  }, []);
  return { opening, error, open, close, active: useHelpActive() };
}
