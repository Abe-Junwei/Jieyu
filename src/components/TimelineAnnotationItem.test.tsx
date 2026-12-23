// @vitest-environment jsdom
import { act, cleanup, render, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TimelineAnnotationItem, type TimelineAnnotationItemProps } from './TimelineAnnotationItem';

vi.mock('../ai/config/featureFlags', async (importOriginal) => {
  const original = await importOriginal<typeof import('../ai/config/featureFlags')>();
  return {
    ...original,
    featureFlags: { ...original.featureFlags, desktopLayerRecordsEnabled: true },
  };
});

const ignore = () => {};
const props: TimelineAnnotationItemProps = {
  unitId: 'unit',
  left: 0,
  width: 24,
  isSelected: false,
  isActive: false,
  isCompact: false,
  title: 'river',
  draft: 'river',
  onClick: ignore,
  onContextMenu: ignore,
  onDoubleClick: ignore,
  onResizeStartPointerDown: ignore,
  onResizeEndPointerDown: ignore,
  onChange: ignore,
  onBlur: ignore,
  onKeyDown: ignore,
};
afterEach(cleanup);

it('keeps body cues in sync with drafts and removes them for empty, editing, skipped and audio cards', () => {
  const { container, rerender } = render(<TimelineAnnotationItem {...props} />);
  const cue = () => container.querySelector('.timeline-annotation-content-mark');
  expect(cue()?.getAttribute('aria-hidden')).toBe('true');
  expect(cue()?.children).toHaveLength(3);
  for (const override of [
    { draft: '  \n ' },
    { isActive: true },
    { skipProcessing: true },
    { content: <button>Record</button> },
  ]) {
    rerender(<TimelineAnnotationItem {...props} {...override} />);
    expect(cue()).toBeNull();
  }
  rerender(<TimelineAnnotationItem {...props} draft="restored draft" />);
  expect(cue()).not.toBeNull();
  expect(container.querySelector('.timeline-annotation-text')?.textContent).toBe('restored draft');
});

it('reserves text and embedded audio controls for their own context menus', () => {
  const menu = vi.fn();
  const view = render(<TimelineAnnotationItem {...props} isActive onContextMenu={menu} />);
  const input = view.container.querySelector('input')!;
  expect(fireEvent.contextMenu(input)).toBe(true);
  expect(menu).not.toHaveBeenCalled();
  view.rerender(
    <TimelineAnnotationItem
      {...props}
      content={<span className="timeline-translation-audio-controls">Audio tools</span>}
      onContextMenu={menu}
    />,
  );
  fireEvent.contextMenu(view.container.querySelector('.timeline-translation-audio-controls')!);
  expect(menu).not.toHaveBeenCalled();
  fireEvent.contextMenu(view.container.querySelector('.timeline-annotation')!);
  expect(menu).toHaveBeenCalledOnce();
});

it('hides status badges only while editing text and restores them on exit', () => {
  const marked = { ...props, selfCertainty: 'certain' as const, noteCount: 1, onNoteClick: ignore };
  const view = render(<TimelineAnnotationItem {...marked} />);
  const badges = () =>
    view.container.querySelectorAll(
      '.timeline-annotation-self-certainty, .timeline-annotation-note-icon',
    );
  expect(badges()).toHaveLength(2);
  view.rerender(<TimelineAnnotationItem {...marked} isActive />);
  expect(view.container.querySelector('input')).not.toBeNull();
  expect(badges()).toHaveLength(0);
  expect(view.container.querySelector('.timeline-annotation-has-self-certainty')).toBeNull();
  view.rerender(<TimelineAnnotationItem {...marked} draft="edited" />);
  expect(badges()).toHaveLength(2);
});

it('places retained timing between the speaker and text, keeping its slot while editing', () => {
  const marked = {
    ...props,
    locale: 'en-US' as const,
    speakerName: '阿岚',
    recipientLabel: '阿林',
    grammarMark: 'suspect' as const,
    retainedTime: '00:00:01.000–00:00:02.000',
    selfCertainty: 'certain' as const,
    noteCount: 1,
    onNoteClick: ignore,
  };
  const view = render(<TimelineAnnotationItem {...marked} />);
  const speaker = view.getByTestId('speaker-name');
  const slot = view.container.querySelector('.desktop-tx-retained-time-slot');
  expect(speaker.firstElementChild).toHaveAttribute('data-person-role', 'speaker');
  expect(speaker.firstElementChild?.querySelector('.lucide-speech')).toBeInTheDocument();
  expect(speaker.firstElementChild?.textContent).toBe('阿岚');
  expect(speaker.lastElementChild).toHaveAttribute('data-person-role', 'addressee');
  expect(speaker.lastElementChild?.querySelector('.lucide-user-round')).toBeInTheDocument();
  expect(view.getByRole('button', { name: 'Addressee · 阿林' })).toBe(speaker.lastElementChild);
  expect(speaker.nextElementSibling).toBe(slot);
  const body = slot?.nextElementSibling;
  expect(body).toHaveClass('timeline-annotation-text');
  expect(body?.firstElementChild).toHaveAttribute('data-mark', '?');
  expect(body?.textContent).toBe('river');
  expect(slot?.querySelector('.lucide-list-clock')).not.toBeNull();
  view.rerender(<TimelineAnnotationItem {...marked} isActive />);
  expect(view.container.querySelector('.desktop-tx-retained-time-slot')).not.toBeNull();
  expect(view.container.querySelector('.lucide-list-clock')).toBeNull();
});

it('keeps focus when an aligned segment loses its last newline', () => {
  let typed = '';
  const onChange = vi.fn((event: { target: { value: string } }) => {
    typed = event.target.value;
  });
  const view = render(
    <TimelineAnnotationItem {...props} isActive draft={'甲\n乙'} onChange={onChange} />,
  );
  const area = view.container.querySelector('textarea');
  expect(area).not.toBeNull();
  area!.focus();
  view.rerender(<TimelineAnnotationItem {...props} isActive draft="甲乙" onChange={onChange} />);
  const field = view.container.querySelector('textarea');
  expect(field).toBe(area);
  expect(document.activeElement).toBe(field);
  fireEvent.change(field!, { target: { value: '甲乙丙' } });
  expect(typed).toBe('甲乙丙');
});

it('shares lane measurement and updates collapsed labels without resubscribing to identical styles', () => {
  let notify!: ResizeObserverCallback;
  const observe = vi.fn(),
    disconnect = vi.fn(),
    unobserve = vi.fn();
  const observer = { observe, disconnect, unobserve };
  const makeObserver = vi.fn(function (callback: ResizeObserverCallback) {
    notify = callback;
    return observer;
  });
  vi.stubGlobal('ResizeObserver', makeObserver);
  try {
    const lane = (editing = false) => (
      <div className="desktop-tx-lane">
        {['a', 'b'].map((id) => (
          <TimelineAnnotationItem
            key={id}
            {...props}
            unitId={id}
            isActive={editing && id === 'a'}
            layerStyle={{ fontSize: '14px' }}
          />
        ))}
      </div>
    );
    const view = render(lane());
    const card = view.container.querySelector('.timeline-annotation')!;
    const target = card.querySelector('.timeline-annotation-text')!;
    expect(makeObserver).toHaveBeenCalledTimes(1);
    view.rerender(lane());
    expect(observe).toHaveBeenCalledTimes(2);
    const resize = (width: number) =>
      act(() =>
        notify(
          [{ target, contentRect: new DOMRect(0, 0, width, 20) } as ResizeObserverEntry],
          observer,
        ),
      );
    resize(0);
    expect(card.classList.contains('timeline-annotation-text-collapsed')).toBe(true);
    resize(200);
    expect(card.classList.contains('timeline-annotation-text-collapsed')).toBe(false);
    resize(0);
    view.rerender(lane(true));
    expect(document.activeElement).toBe(card.querySelector('.timeline-annotation-input'));
    expect(card.classList.contains('timeline-annotation-text-collapsed')).toBe(false);
    view.rerender(lane());
    resize(0); // notification for the detached label
    expect(card.classList.contains('timeline-annotation-text-collapsed')).toBe(false);
    view.unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
