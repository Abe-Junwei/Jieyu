import { beforeEach, expect, it, vi } from 'vitest';
const ipc = vi.hoisted(() => ({ send: vi.fn(), on: vi.fn() }));
vi.mock('electron', () => ({ ipcRenderer: ipc }));
beforeEach(() => {
  vi.resetModules();
  ipc.send.mockReset();
  ipc.on.mockReset();
});
async function fixture() {
  const api = await import('./desktopCloseFlush');
  const flush = ipc.on.mock.calls.find(
    (call) => call[0] === 'desktop:flush-close',
  )![1] as () => void;
  return { ...api, flush };
}
it('waits for the unknown form as well as the saved body, regardless of reply order', async () => {
  const f = await fixture();
  let form = '';
  f.subscribeDesktopTextClose((token) => f.reportDesktopTextClose('saved', token));
  f.subscribeDesktopTextClose((token) => {
    form = token;
  });
  f.flush();
  expect(ipc.send).not.toHaveBeenCalled();
  f.reportDesktopTextClose('unknown', form);
  expect(ipc.send).toHaveBeenCalledExactlyOnceWith('desktop:flush-close-result', 'unknown');
});
it('ignores duplicate and late replies and lets a current modal block native close', async () => {
  const f = await fixture();
  const tokens: string[] = [];
  f.subscribeDesktopTextClose((token) => tokens.push(token));
  f.flush();
  const old = tokens[0]!;
  f.flush();
  const current = tokens[1]!;
  f.reportDesktopTextClose('saved', old);
  expect(ipc.send).not.toHaveBeenCalled();
  f.reportDesktopTextClose('stay', current);
  f.reportDesktopTextClose('saved', current);
  expect(ipc.send).toHaveBeenCalledExactlyOnceWith('desktop:flush-close-result', 'stay');
});
it('waits for an asynchronous reply across effect resubscription and preserves explicit discard', async () => {
  const f = await fixture();
  const tokens: string[] = [];
  f.subscribeDesktopTextClose((token) => f.reportDesktopTextClose('saved', token));
  const stop = f.subscribeDesktopTextClose((token) => tokens.push(token));
  f.flush();
  f.reportDesktopTextClose('saved', tokens[0]);
  expect(ipc.send).toHaveBeenLastCalledWith('desktop:flush-close-result', 'saved');
  ipc.send.mockClear();
  f.flush();
  stop();
  expect(ipc.send).not.toHaveBeenCalled();
  f.reportDesktopTextClose('stay', tokens[1]);
  expect(ipc.send).toHaveBeenCalledExactlyOnceWith('desktop:flush-close-result', 'stay');
  f.resetDesktopTextClose();
  f.reportDesktopTextClose('discarded');
  expect(ipc.send).toHaveBeenLastCalledWith('desktop:flush-close-result', 'discarded');
});
