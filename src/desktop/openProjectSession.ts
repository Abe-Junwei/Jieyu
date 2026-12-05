import type { RecentProject } from './skeleton/recentProjects';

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

// Locators visited by this window; only the current project holds a write session.
export type OpenedProject = RecentProject & { restoredFrom?: string };
let openedProjects: OpenedProject[] = [];
const projectListeners = new Set<() => void>();
export const readOpenedProjects = () => openedProjects;
export function subscribeOpenedProjects(listener: () => void): () => void {
  projectListeners.add(listener);
  return () => {
    projectListeners.delete(listener);
  };
}
export function rememberOpenedProject(entry: OpenedProject): void {
  const index = openedProjects.findIndex((p) => p.absolutePath === entry.absolutePath);
  const next = { ...openedProjects[index], ...entry };
  if (index >= 0 && JSON.stringify(openedProjects[index]) === JSON.stringify(next)) return;
  openedProjects =
    index < 0 ? [...openedProjects, entry] : openedProjects.map((p, i) => (i === index ? next : p));
  projectListeners.forEach((listener) => listener());
}
