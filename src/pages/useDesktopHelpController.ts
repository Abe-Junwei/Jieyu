import { useCallback, useEffect, useRef, useState } from 'react';
import { t, type Locale } from '../i18n';

type HelpHost = { openHelp(topic: string): Promise<void> };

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
        await host.openHelp(topic);
      } catch {
        if (mounted.current) setError(t(locale, 'app.help.failed'));
      } finally {
        inFlight.current = false;
        if (mounted.current) setOpening(false);
      }
    },
    [locale],
  );
  return { opening, error, open };
}
