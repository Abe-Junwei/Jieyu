import { MotionRows } from '../components/ui/MotionRows';
import { DesktopCollectionState } from './DesktopCollectionState';
import { useRef, type Ref } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardContent } from './DesktopDashboardContent';
import { DesktopDashboardToolbar } from './DesktopDashboardBrowseControls';

export function DesktopDashboardManuscripts({
  model,
  switching,
  host,
  sessionId,
  onInfo,
  onCreate,
  createButton,
}: {
  model: ReturnType<typeof useDesktopDashboardController>;
  switching?: boolean;
  host: DesktopReadHost;
  sessionId: string;
  onInfo: (item: OverviewManuscript) => void;
  onCreate: () => void;
  createButton: Ref<HTMLButtonElement>;
}) {
  const locale = useLocale();
  const data = model.overview.data;
  const counts = data?.contentCounts;
  const collection = useRef<HTMLDivElement>(null);
  return (
    <>
      <DesktopDashboardToolbar
        section="manuscripts"
        model={model}
        collection={collection}
        view={model.view}
        onView={model.chooseView}
        sort={model.sorts.manuscripts}
        onSort={(sort) => model.chooseSort('manuscripts', sort)}
      >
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
      </DesktopDashboardToolbar>
      <div
        ref={collection}
        className="dashboard-collection"
        id="dashboard-manuscripts"
        role="tabpanel"
        aria-labelledby="dashboard-manuscripts-tab"
      >
        <MotionRows
          root={collection}
          view={model.view}
          selector=".dashboard-entry"
          scope={JSON.stringify([sessionId, model.view, model.query])}
          order={JSON.stringify(model.items.map((item) => item.id))}
        />
        <DesktopCollectionState
          suppressIllustration={!!switching}
          hasMaterials={Boolean(
            data?.recordings.count ||
            counts?.audio ||
            counts?.image ||
            counts?.document ||
            counts?.other,
          )}
          query={model.overview}
          total={data?.manuscripts.length}
          matches={model.items.length}
          filtered={Boolean(model.input)}
        />
        {data && (
          <DesktopDashboardContent
            {...{ host, sessionId }}
            items={model.items}
            view={model.view}
            onOpen={(item) => void model.open(item)}
            onInfo={onInfo}
          />
        )}
      </div>
    </>
  );
}
