/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DesktopTranscriptionPointTrack,
  formatPointReadout,
} from './DesktopTranscriptionPointTrack';
import type { DesktopPointTrackApi } from './useDesktopTranscriptionPointController';

function api(partial: Partial<DesktopPointTrackApi>): DesktopPointTrackApi {
  return {
    selected: { layerId: 'pt', pointId: 'a' },
    editingId: 'a',
    draft: 'ni',
    drag: null,
    menu: null,
    setDraft: vi.fn(),
    clearSelection: vi.fn(),
    navigatePoint: vi.fn(),
    onTrackPointerDown: vi.fn(),
    onPointPointerDown: vi.fn(),
    onLabelPointerDown: vi.fn(),
    onPointContextMenu: vi.fn(),
    closeMenu: vi.fn(),
    editPoint: vi.fn(),
    seekSelected: vi.fn(),
    deleteSelected: vi.fn(),
    movePoint: vi.fn(),
    deletePoint: vi.fn(),
    commitLabel: vi.fn(),
    cancelEdit: vi.fn(),
    shownTimeMs: (point) => point.timeMs,
    ...partial,
  };
}

it('does not create a point while a filter blocks new points', () => {
  const onTrackPointerDown = vi.fn();
  render(
    <DesktopTranscriptionPointTrack
      locale="zh-CN"
      layerId="pt"
      points={[]}
      duration={10}
      zoomPxPerSec={10}
      pointsApi={api({ onTrackPointerDown })}
      createDisabledReason="请先恢复全部说话人，再执行此操作。"
    />,
  );
  fireEvent.pointerDown(document.querySelector('.desktop-tx-point-track')!);
  expect(onTrackPointerDown).not.toHaveBeenCalled();
  expect(screen.getByText('请先恢复全部说话人，再执行此操作。')).toBeTruthy();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function guideHeight(): string {
  return (
    document
      .querySelector<HTMLElement>('.desktop-tx-point-guide')
      ?.style.getPropertyValue('--point-guide-height') ?? ''
  );
}

function guideLeftPx(): number | null {
  const raw = document
    .querySelector<HTMLElement>('.desktop-tx-point-guide')
    ?.style.getPropertyValue('--point-guide-left');
  if (raw === undefined || raw === '') return null;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

/** The 1px guide overlaps the label column when its x is still inside that column. */
function guideCoversRect(rect: DOMRect): boolean {
  const left = guideLeftPx();
  if (left === null) return false;
  return left < rect.right && left + 1 > rect.left;
}

/** Wave top is 10. The point lane's top is 50 + the preceding row's height. */
function installStackedRects(aboveHeight: () => number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const above = aboveHeight();
    if (this.classList.contains('desktop-tx-wave')) return new DOMRect(0, 10, 400, 40);
    if (this.classList.contains('desktop-tx-point-track'))
      return new DOMRect(20, 50 + above, 360, 36);
    if (this.dataset.layerId === 'pt') return new DOMRect(0, 50 + above, 400, 36);
    if (this.dataset.layerId === 'above' || this.classList.contains('desktop-tx-layer-strip')) {
      return new DOMRect(0, 50, 400, above);
    }
    return new DOMRect(0, 0, 0, 0);
  });
}

function renderSelectedGuide() {
  render(
    <div>
      <div className="desktop-tx-wave" />
      <div className="desktop-tx-tiers">
        <div className="desktop-tx-lane" data-layer-id="above" />
        <div className="desktop-tx-lane is-point" data-layer-id="pt">
          <DesktopTranscriptionPointTrack
            locale="zh-CN"
            layerId="pt"
            points={[{ id: 'a', timeMs: 500, label: '拍手' }]}
            duration={10}
            zoomPxPerSec={100}
            pointsApi={api({
              selected: { layerId: 'pt', pointId: 'a' },
              editingId: null,
              draft: '',
            })}
          />
        </div>
      </div>
    </div>,
  );
}

describe('formatPointReadout', () => {
  it('formats m:ss.mmm', () => {
    expect(formatPointReadout(12450)).toBe('0:12.450');
    expect(formatPointReadout(65000)).toBe('1:05.000');
  });
});

describe('DesktopTranscriptionPointTrack', () => {
  it('does not commit the label while an IME composition is open', () => {
    const pointsApi = api({});
    render(
      <DesktopTranscriptionPointTrack
        locale="zh-CN"
        layerId="pt"
        points={[{ id: 'a', timeMs: 500, label: '' }]}
        duration={10}
        zoomPxPerSec={100}
        pointsApi={pointsApi}
      />,
    );
    const input = screen.getByDisplayValue('ni');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(pointsApi.commitLabel).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 13 });
    expect(pointsApi.commitLabel).toHaveBeenCalledTimes(1);
  });

  it('shows an empty-track hint and routes label re-click to the edit gate', () => {
    const pointsApi = api({ selected: null, editingId: null, draft: '' });
    const { rerender } = render(
      <DesktopTranscriptionPointTrack
        locale="zh-CN"
        layerId="pt"
        points={[]}
        duration={10}
        zoomPxPerSec={100}
        pointsApi={pointsApi}
      />,
    );
    expect(screen.getByText('单击添加事件')).toBeTruthy();

    const selectedApi = api({
      selected: { layerId: 'pt', pointId: 'a' },
      editingId: null,
      draft: '',
    });
    rerender(
      <DesktopTranscriptionPointTrack
        locale="zh-CN"
        layerId="pt"
        points={[{ id: 'a', timeMs: 500, label: '拍手' }]}
        duration={10}
        zoomPxPerSec={100}
        pointsApi={selectedApi}
      />,
    );
    fireEvent.pointerDown(screen.getByText('拍手'));
    expect(selectedApi.onLabelPointerDown).toHaveBeenCalledTimes(1);
  });

  it('portals a drag readout outside the clipping point track', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return new DOMRect(0, this.classList.contains('desktop-tx-wave') ? 0 : 100, 200, 36);
    });
    const pointsApi = api({
      selected: { layerId: 'pt', pointId: 'a' },
      editingId: null,
      draft: '',
      drag: { layerId: 'pt', pointId: 'a', timeMs: 12450 },
      shownTimeMs: () => 12450,
    });
    render(
      <>
        <div className="desktop-tx-wave" />
        <div className="desktop-tx-lane" data-layer-id="pt">
          <DesktopTranscriptionPointTrack
            locale="zh-CN"
            layerId="pt"
            points={[{ id: 'a', timeMs: 500, label: 'a' }]}
            duration={30}
            zoomPxPerSec={100}
            pointsApi={pointsApi}
          />
        </div>
      </>,
    );
    expect(screen.getByText('0:12.450').closest('.desktop-tx-lane')).toBeNull();
    expect(document.querySelectorAll('.desktop-tx-pin.is-dragging')).toHaveLength(1);
    expect(document.querySelectorAll('.desktop-tx-pin.is-preview')).toHaveLength(0);
  });

  it('shortens the guide when a layer above changes height without zoom or scroll', async () => {
    const above = { height: 80 };
    installStackedRects(() => above.height);
    renderSelectedGuide();
    expect(guideHeight()).toBe('120px');

    above.height = 28;
    const lane = document.querySelector<HTMLElement>('.desktop-tx-lane[data-layer-id="above"]');
    if (lane === null) throw new Error('preceding lane missing');
    await act(async () => {
      lane.style.setProperty('--lane-height', '28px');
    });
    await waitFor(() => expect(guideHeight()).toBe('68px'));
  });

  it('shortens the guide when a layer above is replaced by a strip', async () => {
    const above = { height: 80 };
    installStackedRects(() =>
      document.querySelector('.desktop-tx-layer-strip') === null ? above.height : 28,
    );
    renderSelectedGuide();
    expect(guideHeight()).toBe('120px');

    const lane = document.querySelector<HTMLElement>('.desktop-tx-lane[data-layer-id="above"]');
    if (lane === null) throw new Error('preceding lane missing');
    const strip = document.createElement('div');
    strip.className = 'desktop-tx-layer-strip';
    strip.dataset.layerId = 'above';
    await act(async () => {
      lane.replaceWith(strip);
    });
    await waitFor(() => expect(guideHeight()).toBe('68px'));
  });

  it('hides the guide after horizontal scroll moves it onto the layer labels', async () => {
    const labelWidth = 148;
    const pointOffsetPx = 50;
    const scroll = { left: 0 };
    const view = { width: 240 };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('desktop-tx-wave'))
        return new DOMRect(labelWidth, 10, view.width, 40);
      if (this.classList.contains('desktop-tx-lane__body'))
        return new DOMRect(labelWidth, 50, view.width, 36);
      if (this.classList.contains('desktop-tx-layer-label'))
        return new DOMRect(0, 50, labelWidth, 36);
      if (this.classList.contains('desktop-tx-point-track'))
        return new DOMRect(labelWidth - scroll.left, 50, 1000, 36);
      if (this.dataset.layerId === 'pt') return new DOMRect(0, 50, labelWidth + view.width, 36);
      return new DOMRect(0, 0, 0, 0);
    });
    render(
      <div>
        <div className="desktop-tx-wave" />
        <div className="desktop-tx-tiers">
          <div className="desktop-tx-lane is-point" data-layer-id="pt">
            <div className="desktop-tx-layer-label">点层</div>
            <div className="desktop-tx-lane__body">
              <DesktopTranscriptionPointTrack
                locale="zh-CN"
                layerId="pt"
                points={[{ id: 'a', timeMs: 500, label: '拍手' }]}
                duration={30}
                zoomPxPerSec={100}
                pointsApi={api({
                  selected: { layerId: 'pt', pointId: 'a' },
                  editingId: null,
                  draft: '',
                })}
              />
            </div>
          </div>
        </div>
      </div>,
    );
    const label = document.querySelector('.desktop-tx-layer-label');
    const body = document.querySelector('.desktop-tx-lane__body');
    if (!(label instanceof HTMLElement) || !(body instanceof HTMLElement)) {
      throw new Error('timeline label or viewport missing');
    }
    expect(guideLeftPx()).toBe(labelWidth + pointOffsetPx);
    expect(guideHeight()).toBe('40px');
    expect(guideCoversRect(label.getBoundingClientRect())).toBe(false);
    // The readout is centered on the line. Clip it at the lane edge so it
    // cannot hang over the 148px label column.
    const guide = document.querySelector<HTMLElement>('.desktop-tx-point-guide');
    expect(guide?.style.getPropertyValue('--point-guide-clip-left')).toBe(`${-pointOffsetPx}px`);

    // 500ms at 100px/s sits 50px into the track. Scrolling 168px puts the
    // guide at x=30, inside the 148px label column, while the pin is clipped.
    scroll.left = labelWidth + pointOffsetPx - 30;
    await act(async () => {
      body.dispatchEvent(new Event('scroll'));
    });
    expect(guideCoversRect(label.getBoundingClientRect())).toBe(false);
    expect(guideLeftPx()).toBeNull();

    scroll.left = 0;
    await act(async () => {
      body.dispatchEvent(new Event('scroll'));
    });
    expect(guideLeftPx()).toBe(labelWidth + pointOffsetPx);
    expect(guideHeight()).toBe('40px');

    view.width = 40;
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(guideLeftPx()).toBeNull();
  });

  it('hides the guide when the lane body extends under the layer name', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('desktop-tx-wave')) return new DOMRect(148, 10, 240, 40);
      if (this.classList.contains('desktop-tx-lane__body')) return new DOMRect(0, 50, 388, 36);
      if (this.classList.contains('desktop-tx-layer-label')) return new DOMRect(0, 50, 148, 36);
      if (this.classList.contains('desktop-tx-point-track')) return new DOMRect(0, 50, 1000, 36);
      if (this.dataset.layerId === 'pt') return new DOMRect(0, 50, 388, 36);
      return new DOMRect(0, 0, 0, 0);
    });
    render(
      <div>
        <div className="desktop-tx-wave" />
        <div className="desktop-tx-tiers">
          <div className="desktop-tx-lane is-point" data-layer-id="pt">
            <div className="desktop-tx-layer-label">点层</div>
            <div className="desktop-tx-lane__body">
              <DesktopTranscriptionPointTrack
                locale="zh-CN"
                layerId="pt"
                points={[{ id: 'a', timeMs: 300, label: '拍手' }]}
                duration={30}
                zoomPxPerSec={100}
                pointsApi={api({
                  selected: { layerId: 'pt', pointId: 'a' },
                  editingId: null,
                  draft: '',
                })}
              />
            </div>
          </div>
        </div>
      </div>,
    );
    // 300ms at 100px/s is x=30, inside the label column, even though that x
    // is still inside a lane body that starts at the window edge.
    const label = document.querySelector('.desktop-tx-layer-label');
    if (!(label instanceof HTMLElement)) throw new Error('layer label missing');
    expect(guideCoversRect(label.getBoundingClientRect())).toBe(false);
    expect(guideLeftPx()).toBeNull();
  });
});
