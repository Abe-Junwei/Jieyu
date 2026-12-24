import { useEffect, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { createDesktopClient, type AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';

type Preview = { name: string; sourceName: string | null };
type Problem = 'conflict' | 'invalid' | 'failed';
type Result = { key: string; preview?: Preview; problem?: Problem };

function problem(error: unknown): Problem {
  const text = String(error);
  if (text.includes('naming filename conflict')) return 'conflict';
  if (text.includes('naming filename invalid')) return 'invalid';
  return 'failed';
}

// Keep a user-entered title independent of the selected recording. Suggestions
// are scoped to the exact source and draft that produced them.
export function useManuscriptName(
  host: DesktopReadHost,
  sessionId: string,
  source: AssetCatalogItem | null,
) {
  const locale = useLocale();
  const enabled = featureFlags.desktopAssetNamingEnabled;
  const [typed, setTyped] = useState<string | undefined>();
  const [legacySource, setLegacySource] = useState(() =>
    !enabled && !source?.sensitivity ? source?.asset.display_name : undefined,
  );
  const [result, setResult] = useState<Result>();
  const [label, setLabel] = useState<{
    sessionId: string;
    assetId: string | null;
    name: string | null;
  }>();
  const [version, setVersion] = useState(0);
  const [changed, setChanged] = useState(false);
  const assetId = source?.asset.id ?? null;
  const suggested = typed === undefined && assetId !== null;
  const active = enabled && (suggested || !!typed?.trim());
  const key = JSON.stringify([sessionId, assetId, typed, version]);
  const { desktopCall } = host;
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    const timer = setTimeout(
      () => {
        const client = createDesktopClient({ desktopCall });
        void client
          .previewManuscriptName(sessionId, {
            assetId,
            ...(typed === undefined ? {} : { name: typed }),
          })
          .then(
            (preview) => {
              if (disposed) return;
              setLabel({ sessionId, assetId, name: preview.sourceName });
              setResult({ key, preview });
            },
            (error) => {
              if (disposed) return;
              const issue = problem(error);
              if (issue === 'failed') setLabel(undefined);
              setResult({ key, problem: issue });
            },
          );
      },
      typed === undefined ? 0 : 120,
    );
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [active, assetId, desktopCall, key, sessionId, typed]);
  const current = result?.key === key ? result : undefined;
  const preview = current?.preview;
  const issue = current?.problem;
  const name = typed ?? preview?.name ?? legacySource?.replace(/\.[^.]+$/, '') ?? '';
  return {
    name,
    sourceName: !enabled
      ? source?.sensitivity || (version > 0 && source)
        ? t(locale, 'app.material.sourceLabel')
        : source?.asset.display_name
      : !assetId
        ? undefined
        : ((label?.sessionId === sessionId && label.assetId === assetId ? label.name : null) ??
          t(locale, 'app.material.sourceLabel')),
    setName: (value: string) => {
      setTyped(value);
      setChanged(false);
    },
    onSourceChange: () => {
      if (!enabled) {
        setLegacySource(undefined);
        setVersion(0);
        return;
      }
      setLabel(undefined);
      if (!typed?.trim()) setTyped(undefined);
      setChanged(false);
      setVersion((v) => v + 1);
    },
    refresh: (stale = false) => {
      setLegacySource(undefined);
      setLabel(undefined);
      setVersion((v) => v + 1);
      setChanged(stale);
    },
    pending: active && !current,
    changed: changed && (!enabled || !!preview),
    retry: issue === 'failed',
    error: issue ? t(locale, `app.manuscript.naming.${issue}`) : null,
    validatedName: preview?.name ?? name,
    intent:
      enabled && preview
        ? {
            mode: suggested ? ('suggested' as const) : ('manual' as const),
            sourceName: preview.sourceName,
          }
        : legacySource && typed === undefined
          ? { mode: 'prefilled' as const, sourceName: legacySource }
          : undefined,
  };
}
