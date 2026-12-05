import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import type { AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import { t, useLocale } from '../i18n';
import { assetTargetLabel } from './desktopAssetAssociationDisplay';
import { sameAssetTarget } from './desktopAssetAssociationDraft';
import type { useDesktopAssetTargetsController } from './useDesktopAssetTargetsController';
export function DesktopAssetTargetPicker({
  targets,
  snapshot,
  disabled,
}: {
  targets: ReturnType<typeof useDesktopAssetTargetsController>;
  snapshot: AssetSnapshot;
  disabled: boolean;
}) {
  const locale = useLocale();
  return (
    <>
      <div
        className="dashboard-view-switch desktop-asset-target-kinds"
        role="group"
        aria-label={t(locale, 'app.assets.targetKind')}
      >
        {(['project', 'manuscript', 'unit', 'lexeme'] as const).map((kind) => (
          <button
            key={kind}
            aria-pressed={targets.kind === kind}
            disabled={disabled}
            onClick={() => targets.chooseKind(kind)}
          >
            {t(locale, `app.assets.target.${kind}`)}
          </button>
        ))}
      </div>
      <FormField label={t(locale, 'app.assets.searchTargets')} htmlFor="asset-target-search">
        <input
          id="asset-target-search"
          disabled={disabled}
          value={targets.input}
          onChange={(event) => targets.changeSearch(event.target.value)}
          onCompositionStart={targets.startComposition}
          onCompositionEnd={(event) => targets.endComposition(event.currentTarget.value)}
        />
      </FormField>
      {targets.page.isFetching && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
      {targets.page.isError && (
        <>
          <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
          <PanelButton disabled={disabled} onClick={() => void targets.page.refetch()}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      )}
      {targets.page.data?.entries.length === 0 && <p>{t(locale, 'app.workspace.noResults')}</p>}
      <fieldset className="desktop-asset-duplicates" disabled={disabled}>
        <legend>{t(locale, 'app.assets.chooseTarget')}</legend>
        {targets.page.data?.entries.map((entry) => {
          const linked = snapshot.links.some((link) => sameAssetTarget(link, entry.target));
          return (
            <label key={entry.target.id}>
              <input
                type="radio"
                name="asset-target"
                checked={
                  targets.selected?.target.id === entry.target.id &&
                  targets.selected.target.kind === entry.target.kind
                }
                onChange={() => targets.setSelected(entry)}
                disabled={linked}
              />
              {assetTargetLabel(entry, locale)}
              {linked && ` · ${t(locale, 'app.assets.alreadyAssociated')}`}
            </label>
          );
        })}
      </fieldset>
      <div className="desktop-asset-pagination">
        <PanelButton
          disabled={disabled || targets.offset === 0}
          onClick={() => targets.changePage(Math.max(0, targets.offset - 50))}
        >
          {t(locale, 'app.customFields.previous')}
        </PanelButton>
        <PanelButton
          disabled={disabled || !targets.page.data || targets.page.data.next === null}
          onClick={() => targets.changePage(targets.page.data!.next!)}
        >
          {t(locale, 'app.customFields.next')}
        </PanelButton>
      </div>
    </>
  );
}
