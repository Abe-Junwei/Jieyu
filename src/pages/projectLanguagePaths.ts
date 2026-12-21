import type { ProjectLanguage } from '../app/desktopProjectReadPageAccess';
import { languagePaths } from '../desktop/languagePaths';
import { dashboardTitle } from './desktopDashboardDisplay';

export type ProjectLanguageOption = Pick<ProjectLanguage, 'id' | 'name' | 'parentId'> &
  Partial<Pick<ProjectLanguage, 'iso6393' | 'glottocode' | 'aliases'>>;

export function projectLanguagePaths(nodes: readonly ProjectLanguageOption[], locale: string) {
  return languagePaths(
    nodes.map((node) => ({
      id: node.id,
      label: dashboardTitle(node.name, locale),
      parentId: node.parentId ?? null,
      iso6393: node.iso6393 ?? null,
      glottocode: node.glottocode ?? null,
      aliases: (node.aliases ?? [])
        .filter((row) => row.aliasType === 'search')
        .map((row) => row.alias),
    })),
  );
}
