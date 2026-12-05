import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { t, useLocale } from '../i18n';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { assetDialogClasses } from './DesktopAssetPreview';
import { ObjectAssetPicker } from './DesktopObjectAssets';
/** Real route navigation lets the workspace's recording/text guard finish before an asset draft starts. */
export function DesktopUnitAssetLink({ unitId }: { unitId: string }) {
  const locale = useLocale();
  return (
    <Link
      className="btn btn-secondary"
      to={`/?${new URLSearchParams({ assetTarget: 'unit', assetTargetId: unitId })}`}
    >
      {t(locale, 'app.assets.selectExisting')}
    </Link>
  );
}
export function DesktopAssetTargetRoute({
  host,
  sessionId,
  targetId,
}: {
  host: DesktopReadHost;
  sessionId: string;
  targetId: string;
}) {
  const locale = useLocale(),
    navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const query = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'target', 'unit', targetId],
    retry: false,
    staleTime: 0,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).searchAssetTargets(sessionId, {
        kind: 'unit',
        query: '',
        offset: 0,
        targetId,
      }),
  });
  const target = query.data?.entries[0];
  const [closing, setClosing] = useState(false);
  const close = () => setClosing(true);
  useEffect(() => {
    if (!closing) return;
    if (target?.available && target.manuscriptId && target.layerId) {
      void navigate(
        `/transcription?${new URLSearchParams({ manuscriptId: target.manuscriptId, layerId: target.layerId, unitId: targetId })}`,
        { replace: true },
      );
    } else {
      const next = new URLSearchParams(search);
      next.delete('assetTarget');
      next.delete('assetTargetId');
      setSearch(next, { replace: true });
    }
    // Unmount the completed editor before route navigation removes its leave blocker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);
  if (closing) return null;
  if (target)
    return (
      <ObjectAssetPicker
        key={`${sessionId}/${targetId}`}
        {...{ host, sessionId, target }}
        onClose={close}
      />
    );
  return (
    <ModalPanel
      {...assetDialogClasses}
      isOpen
      title={t(locale, 'app.assets.selectExisting')}
      closeLabel={t(locale, 'app.dashboard.close')}
      onClose={close}
      footer={<PanelButton onClick={close}>{t(locale, 'app.dashboard.close')}</PanelButton>}
    >
      <p role={query.isFetching ? 'status' : 'alert'}>
        {t(locale, query.isFetching ? 'app.assets.checking' : 'app.assets.targetUnavailable')}
      </p>
      {query.isError && (
        <PanelButton onClick={() => void query.refetch()}>
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      )}
    </ModalPanel>
  );
}
