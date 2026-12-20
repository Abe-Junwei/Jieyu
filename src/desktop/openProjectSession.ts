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
export function trackOpenedProjectSession(entry: OpenedProject): void {
  const index = openedProjects.findIndex((p) => p.absolutePath === entry.absolutePath);
  const next = { ...openedProjects[index], ...entry };
  if (index >= 0 && JSON.stringify(openedProjects[index]) === JSON.stringify(next)) return;
  openedProjects =
    index < 0 ? [...openedProjects, entry] : openedProjects.map((p, i) => (i === index ? next : p));
  projectListeners.forEach((listener) => listener());
}
/** Remove only this window's locator. Recent entries and the project folder are independent. */
export function dismissOpenedProject(entry: OpenedProject) {
  const next = openedProjects.filter(
    (p) => p.projectId !== entry.projectId || p.absolutePath !== entry.absolutePath,
  );
  if (next.length === openedProjects.length) return;
  openedProjects = next;
  projectListeners.forEach((listener) => listener());
}

/** A successful relocate replaces the stale path; a row already at the new path wins. */
export function retargetOpenedProject(previousPath: string, absolutePath: string): void {
  if (previousPath === absolutePath) return;
  const index = openedProjects.findIndex((p) => p.absolutePath === previousPath);
  if (index < 0) return;
  const kept = openedProjects.findIndex((p) => p.absolutePath === absolutePath);
  openedProjects =
    kept >= 0
      ? openedProjects.filter((_, i) => i !== index)
      : openedProjects.map((p, i) => (i === index ? { ...p, absolutePath } : p));
  projectListeners.forEach((listener) => listener());
}
