// @vitest-environment jsdom
import { cleanup, render, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TimelineAnnotationItem, type TimelineAnnotationItemProps } from './TimelineAnnotationItem';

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
    speakerName: '阿岚',
    retainedTime: '00:00:01.000–00:00:02.000',
    selfCertainty: 'certain' as const,
    noteCount: 1,
    onNoteClick: ignore,
  };
  const view = render(<TimelineAnnotationItem {...marked} />);
  const speaker = view.getByTestId('speaker-name');
  const slot = view.container.querySelector('.desktop-tx-retained-time-slot');
  expect(speaker.nextElementSibling).toBe(slot);
  expect(slot?.nextElementSibling).toHaveClass('timeline-annotation-text');
  expect(slot?.querySelector('.lucide-list-clock')).not.toBeNull();
  view.rerender(<TimelineAnnotationItem {...marked} isActive />);
  expect(view.container.querySelector('.desktop-tx-retained-time-slot')).not.toBeNull();
  expect(view.container.querySelector('.lucide-list-clock')).toBeNull();
});
