import { useLayoutEffect, useRef } from 'react';
import { dashboardTitle } from './desktopDashboardDisplay';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { t, tf, useLocale } from '../i18n';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { DirectoryFooter } from './DirectoryFooter';

export function LanguageDirectoryRowActions({
  name,
  disabled,
  onAction,
}: {
  name: string;
  disabled: boolean;
  onAction: () => void;
}) {
  const locale = useLocale();
  return (
    <div className="directory-tree-actions">
      <PanelButton
        variant="ghost"
        size="compact"
        aria-label={tf(locale, 'app.directory.deleteLanguage', { name })}
        disabled={disabled}
        onClick={onAction}
      >
        <JieyuIcon name="Trash2" className={JIEYU_ICON_INLINE} />
      </PanelButton>
    </div>
  );
}

export function DeleteLanguage({ context }: { context: DirectoryContext }) {
  const { model, edit, run, client, sessionId } = context;
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => form.current?.querySelector('button')?.focus(), []);
  const language = model.nodes.find((node) => node.id === context.editing.slice('delete/'.length))!;
  const locale = useLocale();
  const label = dashboardTitle(language.name, locale);
  const snapshot = model.snapshot!;
  const objectLanguages = snapshot.objectLanguages.filter((row) => row.languageId !== language.id);
  const workingLanguages = snapshot.workingLanguages.filter(
    (row) => row.languageId !== language.id,
  );
  const blocked =
    model.nodes.some((node) => node.parentId === language.id) ||
    model.schemes.some((s) => s.languageId === language.id);
  return (
    <form
      className="directory-delete-language"
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        const expectedRevision = language.revision;
        if (
          blocked ||
          !objectLanguages.length ||
          !workingLanguages.length ||
          expectedRevision === undefined
        )
          return;
        run(async (operationId) => {
          const saved = await client.updateProjectMetadata(
            sessionId,
            {
              id: snapshot.id,
              expectedRevision: snapshot.revision,
              patch: {
                objectLanguages,
                workingLanguages,
                newLanguages: [],
                removeLanguages: [{ id: language.id, expectedRevision }],
              },
            },
            operationId,
          );
          return {
            revision: saved.revision,
            select:
              context.language.id === language.id
                ? objectLanguages[0]!.languageId
                : context.language.id,
          };
        });
      }}
    >
      <h2>{tf(locale, 'app.directory.deleteLanguage', { name: label })}</h2>
      <p>
        {t(
          locale,
          blocked
            ? 'app.directory.languageInUse'
            : !objectLanguages.length
              ? 'app.metadata.objectRequired'
              : !workingLanguages.length
                ? 'app.metadata.workingRequired'
                : 'app.directory.deleteWarning',
        )}
      </p>
      <DirectoryFooter
        cancel={() => edit('')}
        title={t(locale, 'app.directory.confirmDrop')}
        saveDisabled={blocked || !objectLanguages.length || !workingLanguages.length}
      />
    </form>
  );
}
