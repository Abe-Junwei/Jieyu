import { useEffect, useState } from 'react';
import { createDesktopClient, type AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { ProjectLanguagePicker } from './ProjectLanguagePicker';
import { projectLanguagePaths } from './projectLanguagePaths';
import { shownLanguageNames, type ShownLanguageDirectory } from './shownLanguageNames';

type Rows = NonNullable<AssetSnapshot['languages']>;
export function DesktopAssetLanguages({
  host,
  sessionId,
  rows,
  original,
  change,
  disabled,
}: {
  host: DesktopReadHost;
  sessionId: string;
  rows: Rows;
  original: Rows;
  change: (rows: Rows) => void;
  disabled: boolean;
}) {
  const locale = useLocale();
  const [directory, setDirectory] = useState<{ id: string; label: string; member: boolean }[]>([]);
  const [names, setNames] = useState<ShownLanguageDirectory>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    async function load() {
      const project = await client.getProject(sessionId);
      if (!project) throw Error('missing project');
      const [snapshot, nodes] = await Promise.all([
        client.getProjectMetadata(sessionId, project.id),
        client.listLanguages(sessionId),
      ]);
      const members = new Set(
        [...snapshot.objectLanguages, ...snapshot.workingLanguages].map((row) => row.languageId),
      );
      const paths = projectLanguagePaths(nodes, locale);
      if (live) {
        setNames({ nodes, displays: snapshot.languageDisplays ?? [] });
        setDirectory(
          nodes.map(({ id, iso6393 }) => {
            const path = paths.get(id)!.path;
            return {
              id,
              member: members.has(id),
              label: iso6393 && !path.includes(' · ' + iso6393) ? path + ' · ' + iso6393 : path,
            };
          }),
        );
      }
    }
    void load().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [host.desktopCall, sessionId, locale]);
  if (failed) return <p role="alert">{t(locale, 'app.directory.error')}</p>;
  // Selected chips are read-only names; the picker options keep registered paths.
  const shown = shownLanguageNames(
    names,
    rows.map((row) => row.languageId),
    locale,
  );
  return (
    <div data-asset-language-fields="">
      <ProjectLanguagePicker
        title={t(locale, 'app.directory.addBinding')}
        label={t(locale, 'app.metadata.projectLanguages')}
        disabled={disabled}
        options={directory.filter((item) => item.member)}
        selected={rows.map(({ languageId: id }) => ({
          id,
          label:
            shown.get(id) ??
            directory.find((item) => item.id === id)?.label ??
            t(locale, 'app.directory.unknown'),
        }))}
        apply={(ids) =>
          change(
            ids.map(
              (languageId) =>
                // Keep hidden bindings, including a saved language removed and reselected before Save.
                rows.find((row) => row.languageId === languageId) ??
                original.find((row) => row.languageId === languageId) ?? {
                  languageId,
                  orthographyId: null,
                },
            ),
          )
        }
      />
    </div>
  );
}
