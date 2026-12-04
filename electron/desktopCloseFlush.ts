import { ipcRenderer } from 'electron';

const participants = new Map<number, (token: string) => void>();
let registration = 0;
let sequence = 0;
let pending: { tokens: Set<string>; results: string[] } | null = null;
const priorities = ['stay', 'unknown', 'blocked', 'failed'];

/** One flush reply includes every active draft/form; an unknown modal cannot lose to a saved body. */
ipcRenderer.on('desktop:flush-close', () => {
  const id = ++sequence;
  const callbacks = [...participants];
  pending = { tokens: new Set(callbacks.map(([key]) => `${id}/${key}`)), results: [] };
  if (callbacks.length === 0) {
    pending = null;
    ipcRenderer.send('desktop:flush-close-result', 'stay');
    return;
  }
  for (const [key, callback] of callbacks) {
    const token = `${id}/${key}`;
    try {
      callback(token);
    } catch {
      reportDesktopTextClose('stay', token);
    }
  }
});
export function subscribeDesktopTextClose(listener: (token: string) => void): () => void {
  const id = ++registration;
  participants.set(id, listener);
  return () => {
    participants.delete(id);
    // An effect can resubscribe while its asynchronous save is still replying to this flush.
  };
}
export function resetDesktopTextClose(): void {
  pending = null;
}
export function reportDesktopTextClose(result: string, token?: string): void {
  if (token === undefined) {
    // The separately confirmed discard command has one workspace owner and no flush token.
    if (pending === null) ipcRenderer.send('desktop:flush-close-result', result);
    return;
  }
  if (!pending?.tokens.delete(token)) return;
  pending.results.push(result === 'saved' || priorities.includes(result) ? result : 'stay');
  if (pending.tokens.size > 0) return;
  const outcome = priorities.find((value) => pending!.results.includes(value)) ?? 'saved';
  pending = null;
  ipcRenderer.send('desktop:flush-close-result', outcome);
}
