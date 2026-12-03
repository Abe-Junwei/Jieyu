import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const snapKey = 'jieyu:desktop-wave-snap';
const gainKey = 'jieyu:desktop-wave-gain';
const Preferences = createContext({
  snap: true,
  gain: 1,
  setSnap: (_snap: boolean) => {},
  setGain: (_gain: number) => {},
});

export function DesktopWavePreferences({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState(() => read(snapKey) !== 'false');
  const [gain, setGain] = useState(() => {
    const stored = Number(read(gainKey));
    return stored >= 0.25 && stored <= 4 ? stored : 1;
  });
  useEffect(() => {
    try {
      localStorage.setItem(snapKey, String(snap));
      localStorage.setItem(gainKey, String(gain));
    } catch {
      // The current window can still use the preference.
    }
  }, [snap, gain]);
  return (
    <Preferences.Provider value={{ snap, gain, setSnap, setGain }}>{children}</Preferences.Provider>
  );
}

export const useDesktopWavePreferences = () => useContext(Preferences);
