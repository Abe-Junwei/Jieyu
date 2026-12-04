let sessionId: string | null = null;
const listeners = new Set<() => void>();

export function subscribeOpenProjectSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function rememberOpenProjectSession(id: string): void {
  if (sessionId === id) return;
  sessionId = id;
  listeners.forEach((listener) => listener());
}

export function readOpenProjectSession(): string | null {
  return sessionId;
}

export function forgetOpenProjectSession(): void {
  if (sessionId === null) return;
  sessionId = null;
  listeners.forEach((listener) => listener());
}
