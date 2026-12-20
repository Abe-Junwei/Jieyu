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
    { language: ProjectLanguage; schemes: ProjectOrthography[] }[]
  >([]);
  const [failed, setFailed] = useState(false);
  const [audio, setAudio] = useState(true);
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
      const pure =
        info.previewKind === 'audio' ||
        (info.previewKind !== 'video' &&
          (info.kind === 'audio' || info.mimeType.startsWith('audio/')));
      const items = await Promise.all(
        nodes
          .filter((n) => members.has(n.id))
          .map(async (language) => ({
            language,
            schemes: pure ? [] : await client.listOrthographies(sessionId, language.id),
          })),
      );
      if (live) {
        setAudio(pure);
        setOptions(items);
      }
    }
    void load().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [host.desktopCall, sessionId, assetId]);
  if (failed) return <p role="alert">{t(locale, 'app.directory.error')}</p>;

  const choices = (id: string) =>
    options
      .filter(
        ({ language }) => language.id === id || !rows.some((r) => r.languageId === language.id),
      )
      .map(({ language }) => (
        <option key={language.id} value={language.id}>
          {dashboardTitle(language.name, locale)} {language.iso6393 ?? ''}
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
  return (
    <fieldset disabled={disabled} className="asset-language-fields">
      <legend>{t(locale, 'app.metadata.projectLanguages')}</legend>
      {rows.map((row) => {
        const entry = options.find((x) => x.language.id === row.languageId);
        const changing = pending?.from === row.languageId;
        return (
          <div key={row.languageId}>
            <div className="asset-language-row">
              <FormField label={t(locale, 'app.directory.select')}>
                <select
                  disabled={!!pending}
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
              {!audio && entry && (
                <FormField label={t(locale, 'app.directory.orthographies')}>
                  <select
                    disabled={!!pending}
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
                  {dashboardTitle(
                    options.find((o) => o.language.id === (pending.to || pending.from))?.language
                      .name ?? {},
                    locale,
                  )}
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
      {choices('').length > 0 && (
        <FormField label={t(locale, 'app.directory.addBinding')}>
          <select
            disabled={!!pending}
            value=""
            onChange={(e) => change([...rows, { languageId: e.target.value, orthographyId: null }])}
          >
            <option disabled value="">
              —
            </option>
            {choices('')}
          </select>
        </FormField>
      )}
    </fieldset>
  );
}
