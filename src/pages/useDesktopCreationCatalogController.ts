import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CreationCatalogLanguage, CreationCatalogPage } from '../desktop/creationCatalogTypes';
import { normalizeLanguageCatalogQuery as normalize } from '../utils/languageCatalogQuery';
import { mergeCreationCatalogLanguage } from '../desktop/creationCatalogSelection';
import type { SelectedCreationLanguage } from './desktopProjectCreationDraft';
export function useDesktopCreationCatalogController(
  host: DesktopReadHost,
  locale: string,
  selected: SelectedCreationLanguage[],
  local: CreationCatalogLanguage[],
) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<CreationCatalogPage>({ entries: [], total: 0, next: null });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [paging, setPaging] = useState<'idle' | 'loading' | 'failed'>('idle');
  const pendingOffset = useRef<number | null>(null);
  const epoch = useRef(0);
  const resolvedEpoch = useRef(-1);
  useEffect(() => {
    const seen = ++epoch.current;
    pendingOffset.current = null;
    setPaging('idle');
    if (!open) return;
    setBusy(true);
    setFailed(false);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (!host.searchCreationLanguages) throw new Error('unavailable');
          const result = await host.searchCreationLanguages({ query, locale });
          if (epoch.current === seen) {
            resolvedEpoch.current = seen;
            setPage(result);
          }
        } catch {
          if (epoch.current === seen) setFailed(true);
        } finally {
          if (epoch.current === seen) setBusy(false);
        }
      })();
    }, 120);
    return () => {
      clearTimeout(timer);
      epoch.current = seen + 1;
    };
  }, [host, query, locale, open, retry]);
  const visible = [
    ...new Map(
      [
        ...local.filter((item) =>
          [
            item.label,
            item.english,
            item.iso6393 ?? '',
            ...Object.values(item.definition.name),
            ...(item.definition.aliases ?? []).map((alias) => alias.alias),
          ].some((value) => normalize(value).includes(normalize(query))),
        ),
        ...(!failed && !busy
          ? page.entries.map((item) => {
              const known = local.find((row) => row.draftId === item.draftId);
              return known ? mergeCreationCatalogLanguage(known, item) : item;
            })
          : []),
      ].map((item) => [item.draftId, item] as const),
    ).values(),
  ].filter((item) => !selected.some((row) => row.language.draftId === item.draftId));
  const more = async () => {
    const offset = page.next;
    if (
      resolvedEpoch.current !== epoch.current ||
      !open ||
      busy ||
      failed ||
      offset === null ||
      !host.searchCreationLanguages ||
      pendingOffset.current === offset
    )
      return;
    const seen = epoch.current;
    pendingOffset.current = offset;
    setPaging('loading');
    try {
      const next = await host.searchCreationLanguages({ query, locale, offset });
      if (epoch.current !== seen) return;
      if (next.next !== null && next.next <= offset) throw new Error('Invalid catalog offset');
      setPage((previous) => ({ ...next, entries: [...previous.entries, ...next.entries] }));
      setPaging('idle');
    } catch {
      if (epoch.current !== seen) return;
      pendingOffset.current = null;
      setPaging('failed');
    }
  };
  return {
    query,
    setQuery,
    open,
    setOpen,
    busy,
    failed,
    entries: visible,
    retry: () => setRetry((value) => value + 1),
    next: page.next,
    more,
    paging,
  };
}
