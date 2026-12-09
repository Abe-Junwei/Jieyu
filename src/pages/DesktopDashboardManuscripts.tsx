import { useRef, type Ref } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardContent } from './DesktopDashboardContent';
import { DesktopDashboardSort } from './DesktopDashboardSort';
import {
  DesktopDashboardSearch,
  DesktopDashboardViewSwitch,
} from './DesktopDashboardBrowseControls';

export function DesktopDashboardManuscripts({
  model,
  host,
  sessionId,
  onInfo,
  onCreate,
  createButton,
}: {
  model: ReturnType<typeof useDesktopDashboardController>;
  host: DesktopReadHost;
  sessionId: string;
  onInfo: (item: OverviewManuscript) => void;
  onCreate: () => void;
  createButton: Ref<HTMLButtonElement>;
}) {
  const locale = useLocale();
  const data = model.overview.data;
  const collection = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="dashboard-toolbar">
        <DesktopDashboardSearch model={model} label={t(locale, 'app.workspace.search')} />
        <PanelButton
          ref={createButton}
          size="compact"
          variant="primary"
          className="dashboard-collection-action"
          disabled={!data}
          onClick={onCreate}
        >
          <JieyuIcon name="Plus" />
          {t(locale, 'app.workspace.newManuscript')}
        </PanelButton>
        <div className="dashboard-browse-controls">
          <DesktopDashboardSort
            sort={model.sorts.manuscripts}
            onSort={(sort) => {
              model.chooseSort('manuscripts', sort);
              if (collection.current) collection.current.scrollTop = 0;
            }}
          />
          <DesktopDashboardViewSwitch
            collection={collection}
            label={t(locale, 'app.workspace.manuscripts')}
            view={model.view}
            onView={model.chooseView}
          />
        </div>
      </div>
      <div
        ref={collection}
        className="dashboard-collection"
        id="dashboard-manuscripts"
        role="tabpanel"
        aria-labelledby="dashboard-manuscripts-tab"
      >
        {model.overview.isFetching && (
          <p role="status" className="dashboard-state">
            {t(locale, 'app.workspace.loading')}
          </p>
        )}
        {model.overview.isError && (
          <div role="alert" className="dashboard-state">
            <p>{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.overview.refetch()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </div>
        )}
        {data && (
          <>
            {model.input && (
              <p className="dashboard-result-count">
                {tf(locale, 'app.workspace.matches', {
                  matches: model.items.length,
                  count: data.manuscripts.length,
                })}
              </p>
            )}
            {model.items.length === 0 && (
              <p className="dashboard-state">
                {t(
                  locale,
                  data.manuscripts.length === 0 ? 'app.workspace.empty' : 'app.workspace.noResults',
                )}
              </p>
            )}
            <DesktopDashboardContent
              {...{ host, sessionId }}
              items={model.items}
              view={model.view}
              onOpen={(item) => void model.open(item)}
              onInfo={onInfo}
            />
          </>
        )}
      </div>
    </>
  );
}
