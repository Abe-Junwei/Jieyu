import { useState } from 'react';

// Directory detail caches are keyed by language ID, which is stable across a rename.
export function useHistoryReload(load: () => Promise<boolean>, clear: () => void) {
  const [historyVersion, advance] = useState(0);
  const [historyRefreshing, setRefreshing] = useState(false);
  return {
    historyVersion,
    historyRefreshing,
    reloadHistory: async () => {
      setRefreshing(true);
      try {
        if (await load()) advance((version) => version + 1);
        else {
          clear();
          throw Error('history readback failed');
        }
      } finally {
        setRefreshing(false);
      }
    },
  };
}
