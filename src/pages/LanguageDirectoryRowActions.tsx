import { useState, useRef } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { LanguageRemovalReferences } from './LanguageRemovalReferences';
import { useLanguageRemoval } from './useLanguageRemoval';
import { FormDeleteConfirmation } from '../components/ui/FormLayout';
import { dashboardTitle } from './desktopDashboardDisplay';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { t, tf, useLocale } from '../i18n';
import type { DirectoryContext } from './DesktopLanguageDirectory';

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

  const language = model.nodes.find((node) => node.id === context.editing.slice('delete/'.length))!;
  const locale = useLocale();
  const label = dashboardTitle(language.name, locale);
  const snapshot = model.snapshot!;
  const objectLanguages = snapshot.objectLanguages.filter((row) => row.languageId !== language.id);
  const workingLanguages = snapshot.workingLanguages.filter(
    (row) => row.languageId !== language.id,
  );
  const preview = useLanguageRemoval(context, [language.id]);
  const blocked =
    model.nodes.some((node) => node.parentId === language.id) ||
    model.schemes.some((s) => s.languageId === language.id);
  return (
    <>
      <LanguageRemovalReferences context={context} preview={preview} />
      <FormDeleteConfirmation
        title={tf(locale, 'app.directory.deleteLanguage', { name: label })}
        description={t(
          locale,
          blocked
            ? 'app.directory.languageInUse'
            : !objectLanguages.length
              ? 'app.metadata.objectRequired'
              : !workingLanguages.length
                ? 'app.metadata.workingRequired'
                : 'app.directory.deleteWarning',
        )}
        confirm={t(
          locale,
          preview.referenced && !preview.blocked
            ? 'app.directory.detach'
            : 'app.directory.confirmDeleteLanguage',
        )}
        onCancel={() => edit('')}
        blocked={
          preview.disabled ||
          context.saving ||
          blocked ||
          !objectLanguages.length ||
          !workingLanguages.length
        }
        onConfirm={() => {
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
                  removeLanguages: [
                    { id: language.id, expectedRevision, ...preview.confirmation(language.id) },
                  ],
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
      />
    </>
  );
}

export function LanguageProfileMenu({
  name,
  disabled,
  onAction,
  scheme = false,
}: Parameters<typeof LanguageDirectoryRowActions>[0] & { scheme?: boolean }) {
  const locale = useLocale();
  const button = useRef<HTMLButtonElement>(null);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        ref={button}
        disabled={disabled}
        aria-label={t(locale, scheme ? 'app.projectInfo.moreSchemes' : 'app.projectInfo.more')}
        aria-haspopup="menu"
        aria-expanded={!!point}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setPoint({ x: box.left, y: box.bottom });
        }}
      >
        <JieyuIcon name="EllipsisVertical" className={JIEYU_ICON_INLINE} />
      </button>
      {point && (
        <ContextMenu
          {...point}
          onClose={() => {
            setPoint(null);
            button.current?.focus();
          }}
          items={[
            {
              label: scheme
                ? t(locale, 'app.directory.removeScheme')
                : tf(locale, 'app.directory.deleteLanguage', { name }),
              danger: true,
              onClick: onAction,
              disabled,
            },
          ]}
        />
      )}
    </>
  );
}
