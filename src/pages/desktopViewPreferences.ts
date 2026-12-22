// Only explicit layout changes enter the retry queue. Never persist a fallback read on mount.
const pending = new Map<string, string>();
const listeners = new Set<() => void>();
export const viewSaveFailed = () => pending.size > 0;
export function subscribeViewFailures(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function readViewPreference(key: string) {
  if (pending.has(key)) return pending.get(key)!;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function saveViewPreference(key: string, value: string) {
  const failed = viewSaveFailed();
  try {
    window.localStorage.setItem(key, value);
    pending.delete(key);
  } catch {
    pending.set(key, value);
  }
  if (failed !== viewSaveFailed()) listeners.forEach((listener) => listener());
}
export function retryViewPreferences() {
  for (const [key, value] of pending) saveViewPreference(key, value);
}
