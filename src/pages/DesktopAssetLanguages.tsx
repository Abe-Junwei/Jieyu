import { ProjectLanguagePicker } from './ProjectLanguagePicker';
import { allowsAssetOrthography } from '../desktop/assetLanguagePolicy';
import { projectLanguagePaths } from './projectLanguagePaths';
import { PanelButton } from '../components/ui/PanelButton';
import { useEffect, useState } from 'react';
import {
  createDesktopClient,
  type AssetSnapshot,
  type ProjectLanguage,
  type ProjectOrthography,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { dashboardTitle } from './desktopDashboardDisplay';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
type Rows = NonNullable<AssetSnapshot['languages']>;
export function DesktopAssetLanguages({
  host,
  sessionId,
  assetId,
  rows,
  pending,
  confirm,
  change,
  disabled,
}: {
  host: DesktopReadHost;
  sessionId: string;
  assetId: string;
  rows: Rows;
  pending: { from: string; to: string } | null;
  confirm: (change: { from: string; to: string } | null) => void;
  change: (value: Rows) => void;
  disabled: boolean;
}) {
  const locale = useLocale();
  const [options, setOptions] = useState<
    {
      language: ProjectLanguage;
      path: string;
      schemes: ProjectOrthography[];
    }[]
  >([]);
  const [failed, setFailed] = useState(false);
  const [allowScheme, setAllowScheme] = useState(false);
  useEffect(() => {
    let live = true;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    async function load() {
      const project = await client.getProject(sessionId);
      if (!project) throw Error('missing project');
      const [snapshot, nodes, info] = await Promise.all([
        client.getProjectMetadata(sessionId, project.id),
        client.listLanguages(sessionId),
        client.inspectProjectAsset(sessionId, assetId),
      ]);
      const members = new Set(
        [...snapshot.objectLanguages, ...snapshot.workingLanguages].map((row) => row.languageId),
      );
      const allowed = allowsAssetOrthography(info);
      const paths = projectLanguagePaths(nodes, locale);
      const items = await Promise.all(
        nodes
          .filter((n) => members.has(n.id))
          .map(async (language) => ({
            language,
            path: paths.get(language.id)!.path,
            schemes: allowed ? await client.listOrthographies(sessionId, language.id) : [],
          })),
      );
      if (live) {
        setAllowScheme(allowed);
        setOptions(items);
      }
    }
    void load().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [host.desktopCall, sessionId, assetId, locale]);
  if (failed) return <p role="alert">{t(locale, 'app.directory.error')}</p>;

  const display = ({ language, path }: (typeof options)[number]) =>
    language.iso6393 && !path.includes(' · ' + language.iso6393)
      ? path + ' · ' + language.iso6393
      : path;
  const assigned = new Set(rows.map((row) => row.languageId));
  const choices = (id: string) =>
    options
      .filter(({ language }) => language.id === id || !assigned.has(language.id))
      .map((entry) => (
        <option key={entry.language.id} value={entry.language.id}>
          {display(entry)}
        </option>
      ));
  const update = (from: string, to: string) => {
    change(
      to
        ? rows.map((row) =>
            row.languageId === from ? { languageId: to, orthographyId: null } : row,
          )
        : rows.filter((row) => row.languageId !== from),
    );
    confirm(null);
  };
  const bindings = rows.length > 0 && (
    <fieldset disabled={disabled} className="asset-language-fields">
      <legend className="form-group-heading">{t(locale, 'app.metadata.projectLanguages')}</legend>
      {rows.map((row) => {
        const entry = options.find((x) => x.language.id === row.languageId);
        const changing = pending?.from === row.languageId;
        return (
          <div key={row.languageId}>
            <div className="asset-language-row">
              <FormField label={t(locale, 'app.directory.select')}>
                <select
                  disabled={!!pending}
                  aria-label={entry && t(locale, 'app.directory.select') + ' · ' + entry.path}
                  value={row.languageId}
                  onChange={(e) =>
                    row.orthographyId
                      ? confirm({ from: row.languageId, to: e.target.value })
                      : update(row.languageId, e.target.value)
                  }
                >
                  {!entry && (
                    <option value={row.languageId}>{t(locale, 'app.directory.unknown')}</option>
                  )}
                  {choices(row.languageId)}
                </select>
              </FormField>
              {allowScheme && entry && (
                <FormField label={t(locale, 'app.directory.orthographies')}>
                  <select
                    disabled={!!pending}
                    aria-label={t(locale, 'app.directory.orthographies') + ' · ' + entry.path}
                    value={row.orthographyId ?? ''}
                    onChange={(e) =>
                      change(
                        rows.map((r) =>
                          r === row ? { ...r, orthographyId: e.target.value || null } : r,
                        ),
                      )
                    }
                  >
                    <option value="">—</option>
                    {entry.schemes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {dashboardTitle(s.name, locale)}
                      </option>
                    ))}
                  </select>
                </FormField>
              )}
              <PanelButton
                aria-label={
                  t(locale, 'app.directory.delete') + ' · ' + (entry?.path ?? row.languageId)
                }
                variant="subtle"
                size="compact"
                disabled={!!pending}
                onClick={() =>
                  row.orthographyId
                    ? confirm({ from: row.languageId, to: '' })
                    : update(row.languageId, '')
                }
              >
                {t(locale, 'app.directory.delete')}
              </PanelButton>
            </div>
            {changing && pending && (
              <div role="alert">
                <p>
                  {t(
                    locale,
                    pending.to ? 'app.directory.removeBinding' : 'app.directory.dropBinding',
                  )}{' '}
                  {entry?.path ?? pending.from}
                  {pending.to &&
                    ' → ' + (options.find((o) => o.language.id === pending.to)?.path ?? pending.to)}
                </p>
                <PanelButton onClick={() => confirm(null)}>
                  {t(locale, 'app.directory.keepBinding')}
                </PanelButton>
                <PanelButton onClick={() => update(pending.from, pending.to)}>
                  {t(
                    locale,
                    pending.to ? 'app.directory.acceptBinding' : 'app.directory.confirmDrop',
                  )}
                </PanelButton>
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
  const available = options.filter(({ language }) => !assigned.has(language.id));
  return (
    <>
      {bindings}
      {available.length > 0 && (
        <ProjectLanguagePicker
          title={t(locale, 'app.directory.addBinding')}
          disabled={disabled || !!pending}
          options={available.map((entry) => ({ id: entry.language.id, label: display(entry) }))}
          apply={(ids) =>
            change([...rows, ...ids.map((languageId) => ({ languageId, orthographyId: null }))])
          }
        />
      )}
    </>
  );
}
