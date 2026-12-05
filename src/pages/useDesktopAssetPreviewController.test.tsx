// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useDesktopAssetPreviewController } from './useDesktopAssetPreviewController';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';

afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});
it.each(['unmount', 'switch'] as const)(
  'revokes a late preview when its owner has gone: %s',
  async (reason) => {
    rememberOpenProjectSession('session');
    let resolve!: (value: unknown) => void;
    const leases = new Set<string>();
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: async (_session, method, input) => {
        if (method === 'assets.preview')
          return new Promise((finish) => {
            resolve = finish;
          });
        if (method === 'assets.releasePreview')
          leases.delete((input as { previewId: string }).previewId);
        return { released: true };
      },
    };
    const app = renderHook(() => useDesktopAssetPreviewController(host, 'session', 'asset'));
    if (reason === 'unmount') app.unmount();
    else rememberOpenProjectSession('new-session');
    await act(async () => {
      leases.add('grant');
      resolve({ previewId: 'grant', url: 'jieyu-media://preview', status: 'ready' });
    });
    await waitFor(() => expect(leases.size).toBe(0));
    expect(app.result.current.preview).toBeNull();
  },
);
