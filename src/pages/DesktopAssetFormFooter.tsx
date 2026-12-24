import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { assetModified } from './desktopAssetDisplay';
import type {
  AssetFormSource,
  useDesktopAssetFormController,
} from './useDesktopAssetFormController';
export function DesktopAssetFormFooter({
  model,
  source,
  ready,
  retained,
}: {
  model: ReturnType<typeof useDesktopAssetFormController>;
  source: AssetFormSource;
  ready: boolean;
  retained: boolean;
}) {
  const locale = useLocale();
  const blocked =
    retained ||
    (!model.unknown && model.naming?.blocked) ||
    model.choicePending ||
    (!model.dirty && !model.unknown && model.captureEnabled) ||
    model.busy ||
    !ready ||
    model.conflict !== null;
  return (
    <>
      {model.captureEnabled && model.snapshot && (
        <time className="metadata-stamp" dateTime={model.snapshot.asset.updated_at}>
          {assetModified(model.snapshot.asset, locale)}
        </time>
      )}
      {model.pendingPeople > 0 && (
        <span className="metadata-stamp" role="status">
          {tf(locale, 'app.directory.pendingCount', { count: model.pendingPeople })}
        </span>
      )}
      <div className="metadata-actions">
        <PanelButton variant="ghost" onClick={model.close} disabled={model.busy || model.unknown}>
          {t(locale, 'app.dashboard.cancel')}
        </PanelButton>
        {model.naming && model.reuse === null && !model.failed && !model.unknown && (
          <PanelButton variant="ghost" disabled={blocked} onClick={() => void model.save(true)}>
            {t(locale, 'app.naming.next')}
          </PanelButton>
        )}
        <PanelButton
          variant="primary"
          disabled={blocked}
          onClick={() => void (model.unknown ? model.check() : model.save())}
        >
          {t(
            locale,
            model.unknown
              ? 'app.metadata.check'
              : source.kind === 'import'
                ? model.naming
                  ? typeof model.reuse === 'string'
                    ? 'app.naming.reuse'
                    : model.failed
                      ? 'app.dashboard.retry'
                      : model.naming.changed
                        ? 'app.naming.confirm'
                        : 'app.naming.import'
                  : model.importFields
                    ? 'app.assets.saveImport'
                    : 'app.assets.import'
                : 'app.metadata.save',
          )}
        </PanelButton>
      </div>
    </>
  );
}
