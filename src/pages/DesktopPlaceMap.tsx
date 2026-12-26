import { OnlineMap } from './DistributionMapView';
import { usePlaceTools, type PickPoint } from './usePlaceTools';
import { DistributionMapPanel } from './DistributionMapPanel';
import { useEffect, useState } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';
import type { BasemapSummary, DesktopReadHost } from '../desktop/projectReadHost';

export interface MapProps {
  paused: boolean;
  describe?: (p: Place) => string;
  host: DesktopReadHost;
  sessionId: string;
  languageId: string;
  places: Place[];
  draft: Place | null;
  selected: string;
  select: (id: string) => void;
  change: (values: Partial<Place>, picking?: boolean) => void;
  setResolving: (pending: boolean) => void;
  resolvePoint: (point: PickPoint, id: string, name: string, country: string | null) => void;
}
export function DesktopPlaceMap(props: MapProps) {
  const [state, setState] = useState<'idle' | 'online' | 'failed'>('idle');
  const [connection, setConnection] = useState<BasemapSummary | null>();
  const { getBasemap } = props.host;
  const tools = usePlaceTools(props, state === 'online' && !!connection);
  useEffect(() => {
    let mounted = true;
    void getBasemap?.().then(
      (value) => {
        if (mounted) {
          setConnection(value);
          if (value) setState('online');
        }
      },
      () => {
        if (mounted) setConnection(null);
      },
    );
    return () => {
      mounted = false;
    };
  }, [getBasemap]);
  return (
    <DistributionMapPanel
      {...props}
      tools={tools.panel}
      note={tools.note}
      connection={connection}
      failed={state === 'failed'}
      retry={() => setState('online')}
      changed={(value) => {
        setConnection(value);
        setState('online');
      }}
    >
      {connection && (
        <OnlineMap
          {...props}
          pick={tools.pick}
          connectionKey={connection.key}
          fail={() => setState('failed')}
        />
      )}
    </DistributionMapPanel>
  );
}
