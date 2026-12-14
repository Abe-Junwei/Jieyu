import { featureFlags } from '../../ai/config/featureFlags';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { useDesktopProjectCreationController } from '../../pages/useDesktopProjectCreationController';
import type { CreationRole } from '../../pages/desktopProjectCreationDraft';
import { t, useLocale } from '../../i18n';
import { DesktopCreationLanguageField } from './DesktopCreationLanguageField';
import { ProjectCreationDialects } from './ProjectCreationDialects';

export function ProjectCreationLanguageRoles({
  host,
  model,
  onRegister,
  expanded,
  toggle,
}: {
  host: DesktopReadHost;
  model: ReturnType<typeof useDesktopProjectCreationController>;
  expanded: ReadonlySet<string>;
  toggle: (key: string) => void;
  onRegister: (role: CreationRole, parentId?: string) => void;
}) {
  const locale = useLocale();
  const compact = featureFlags.desktopFieldworkPanelsEnabled;
  return (['object', 'working'] as const).map((role) => (
    <div key={role} data-creation-role={role}>
      <DesktopCreationLanguageField
        compact={compact}
        multipleSelection={!compact}
        host={host}
        error={
          model.validationAttempt > 0 && !model.lists[role].length
            ? t(locale, `app.metadata.${role}Required`)
            : undefined
        }
        label={t(locale, `app.creation.${role}`)}
        selected={model.lists[role].filter((row) => row.language.parentId === undefined)}
        local={model.localLanguages}
        disabled={model.busy}
        onChange={(next) =>
          model.setLists((previous) => ({
            ...previous,
            [role]: [
              ...next,
              ...previous[role].filter(
                (row) =>
                  row.language.parentId !== undefined &&
                  next.some((parent) => parent.language.draftId === row.language.parentId),
              ),
            ],
          }))
        }
        onRegister={() => onRegister(role)}
        renderLanguageDetails={({ language }) => ({
          expanded: expanded.has(`${role}/${language.draftId}`),
          toggle: () => toggle(`${role}/${language.draftId}`),
          content: (
            <div data-dialect-for={language.draftId}>
              <ProjectCreationDialects
                host={host}
                name={language.label}
                selected={model.lists[role].filter(
                  (row) => row.language.parentId === language.draftId,
                )}
                disabled={model.busy}
                onChange={(rows) => model.setDialects(role, language.draftId, rows)}
                onRegister={() => onRegister(role, language.draftId)}
              />
            </div>
          ),
        })}
      />
    </div>
  ));
}
