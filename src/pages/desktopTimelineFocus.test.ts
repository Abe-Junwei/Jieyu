// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { restoreTimelineOpener } from './desktopTimelineFocus';

test('cancel returns to the matching layer, without displacing a newer control', () => {
  const host = document.createElement('main');
  host.tabIndex = -1;
  const root = document.createElement('div');
  const other = document.createElement('button');
  host.append(root, other);
  document.body.append(host);
  const buttons = ['original', 'translation'].map((layer) => {
    const lane = document.createElement('div');
    lane.className = 'desktop-tx-lane';
    lane.dataset.layerId = layer;
    const button = document.createElement('button');
    button.className = 'timeline-annotation';
    button.dataset.unitId = 'shared';
    lane.append(button);
    root.append(lane);
    return button;
  });
  try {
    if (!globalThis.CSS?.escape)
      vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (s: string) => s });
    host.focus();
    restoreTimelineOpener(root, 'translation', 'shared');
    expect(document.activeElement).toBe(buttons[1]);
    other.focus();
    restoreTimelineOpener(root, 'original', 'shared');
    expect(document.activeElement).toBe(other);
  } finally {
    host.remove();
    vi.unstubAllGlobals();
  }
});
