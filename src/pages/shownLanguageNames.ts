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
 * Display names for languages shown side by side. Unsaved languages use the node's own name.
 */
export function shownLanguageNames(
  directory: ShownLanguageDirectory | undefined,
  ids: readonly string[],
  locale: Locale,
): Map<string, string> {
  if (!directory) return new Map();
  return languageDisplayNames(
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
}
