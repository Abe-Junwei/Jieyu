import { featureFlags } from '../ai/config/featureFlags';
import { languageDisplayNames, type LanguageDisplay } from '../desktop/languageDisplay';
import { tf, type Locale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';

export interface ShownLanguageDirectory {
  nodes: readonly {
    id: string;
    name: Record<string, string>;
    parentId?: string | null | undefined;
    iso6393?: string | null | undefined;
    glottocode?: string | null | undefined;
  }[];
  displays: readonly LanguageDisplay[];
}

/**
 * Display names for languages shown side by side. Ids left out keep the caller's own label:
 * with the entry off, only languages with a saved setting change.
 */
export function shownLanguageNames(
  directory: ShownLanguageDirectory | undefined,
  ids: readonly string[],
  locale: Locale,
): Map<string, string> {
  if (!directory) return new Map();
  const names = languageDisplayNames(
    directory.nodes.map(({ parentId, iso6393, glottocode, id, name }) => ({
      id,
      label: dashboardTitle(name, locale),
      parentId: parentId ?? null,
      iso6393: iso6393 ?? null,
      glottocode: glottocode ?? null,
    })),
    directory.displays,
    ids,
    (name, detail) => tf(locale, 'app.directory.disambiguatedName', { name, detail }),
  );
  if (!featureFlags.desktopLanguageDisplayEnabled) {
    const saved = new Set(directory.displays.map((row) => row.languageId));
    for (const id of names.keys()) if (!saved.has(id)) names.delete(id);
  }
  return names;
}
