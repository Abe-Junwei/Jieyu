import { useState } from 'react';

// Directory detail caches are keyed by language ID, which is stable across a rename.
export function useHistoryReload(load: () => Promise<boolean>, clear: () => void) {
  const [historyVersion, advance] = useState(0);
  return {
    historyVersion,
    reloadHistory: async () => {
      if (await load()) advance((version) => version + 1);
      else {
        clear();
        throw Error('history readback failed');
      }
    },
  };
}
