import { useLanguageFilter } from '../components/desktop/useLanguageFilter';
import { projectLanguagePaths } from './projectLanguagePaths';
import { shownLanguageNames } from './shownLanguageNames';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { FormField } from '../components/ui/FormField';
import { Link } from 'react-router-dom';
import { desktopCorpusLocateHref } from './desktopCorpusLocate';
import { useQuery } from '@tanstack/react-query';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { LayerLanguageMember } from '../app/desktopProjectReadPageAccess';
import type { ProjectLanguage, ProjectOrthography } from '../app/desktopProjectReadPageAccess';
import { t, type Locale } from '../i18n';
import { layerLabel } from './DesktopTranscriptionLayerRows';

export function DesktopLayerLanguageMembers(props: {
  locale: Locale;
  sessionId: string;
  call: NonNullable<DesktopReadHost['desktopCall']>;
  members: LayerLanguageMember[];
  catalog: ProjectLanguage[];
  inUse: readonly string[];
  manuscriptId: string;
  layerId: string;
  locations: { languageId: string; unitId: string; excerpt: string }[];
  onLocate: (() => void) | undefined;
  defaultId: string | null;
  allowAdd: boolean;
  onChange: (members: LayerLanguageMember[]) => void;
}) {
  const { locale, members } = props;
  const paths = projectLanguagePaths(props.catalog, locale);
  const displays = useQuery({
    queryKey: [...desktopQueryKeys.session(props.sessionId), 'languageDisplays'],
    queryFn: async () => {
      const client = createDesktopClient({ desktopCall: props.call });
      const project = await client.getProject(props.sessionId);
      if (!project) return [];
      return (await client.getProjectMetadata(props.sessionId, project.id)).languageDisplays ?? [];
    },
  });
  const shown = shownLanguageNames(
    displays.data ? { nodes: props.catalog, displays: displays.data } : undefined,
    members.map((member) => member.languageId),
    locale,
  );
  const path = (id: string) => paths.get(id)?.path ?? id;
  const label = (id: string) => shown.get(id) ?? path(id);
  const orthographies = useQuery({
    queryKey: [
      ...desktopQueryKeys.session(props.sessionId),
      'layerMemberOrthographies',
      members.map((m) => m.languageId).join(':'),
    ],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          members.map(
            async (m) =>
              [
                m.languageId,
                (await props.call(props.sessionId, 'orthographies.list', {
                  languageId: m.languageId,
                })) as ProjectOrthography[],
              ] as const,
          ),
        ),
      ),
  });
  const available = props.catalog.filter((l) => !members.some((m) => m.languageId === l.id));
  const filter = useLanguageFilter(available.map((node) => paths.get(node.id)!));
  return (
    <div className="desktop-tx-language-members">
      <p>{t(locale, 'app.desktopTranscription.languageMembers')}</p>
      {members.map((member) => (
        <div key={member.languageId} className="desktop-tx-language-member">
          <FormField label={label(member.languageId)}>
            <select
              className="desktop-tx-layer-properties-select"
              value={member.orthographyId ?? ''}
              onChange={(e) =>
                props.onChange(
                  members.map((m) =>
                    m.languageId === member.languageId
                      ? { ...m, orthographyId: e.target.value || null }
                      : m,
                  ),
                )
              }
            >
              <option value="">{t(locale, 'app.desktopTranscription.layerBindingUnset')}</option>
              {(orthographies.data?.[member.languageId] ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {layerLabel(o.name, locale, o.id)}
                </option>
              ))}
            </select>
          </FormField>
          <PanelButton
            variant="subtle"
            size="compact"
            aria-label={
              t(locale, 'app.desktopTranscription.languageRemove') + ' · ' + path(member.languageId)
            }
            disabled={
              member.languageId === props.defaultId || props.inUse.includes(member.languageId)
            }
            title={
              props.inUse.includes(member.languageId)
                ? t(locale, 'app.desktopTranscription.languageInUse')
                : undefined
            }
            onClick={() =>
              props.onChange(members.filter((m) => m.languageId !== member.languageId))
            }
          >
            {t(locale, 'app.desktopTranscription.languageRemove')}
          </PanelButton>
          {props.inUse.includes(member.languageId) ? (
            <div className="desktop-tx-language-use">
              <p>{t(locale, 'app.desktopTranscription.languageInUse')}</p>
              {props.locations
                .filter((l) => l.languageId === member.languageId)
                .map((location) =>
                  props.onLocate ? (
                    <Link
                      key={location.unitId}
                      to={desktopCorpusLocateHref({
                        manuscriptId: props.manuscriptId,
                        layerId: props.layerId,
                        unitId: location.unitId,
                      })}
                      onClick={props.onLocate}
                    >
                      {t(locale, 'app.desktopTranscription.languageLocateUse')} · {location.excerpt}
                    </Link>
                  ) : (
                    <p key={location.unitId}>{location.excerpt}</p>
                  ),
                )}
            </div>
          ) : null}
        </div>
      ))}
      {props.allowAdd && filter.search}
      {props.allowAdd ? (
        <FormField label={t(locale, 'app.desktopTranscription.languageAdd')}>
          <select
            className="desktop-tx-layer-properties-select"
            value=""
            disabled={!available.length}
            onChange={(e) => {
              if (e.target.value)
                props.onChange([...members, { languageId: e.target.value, orthographyId: null }]);
            }}
          >
            <option value="">{t(locale, 'app.desktopTranscription.languageAdd')}</option>
            {available
              .filter((l) => filter.visible(l.id))
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {path(l.id)}
                </option>
              ))}
          </select>
        </FormField>
      ) : null}
    </div>
  );
}
