/** @vitest-environment jsdom */
import { ModalPanel } from '../../components/ui/ModalPanel';
import { StrictMode, useLayoutEffect, useRef, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFocusTrap } from './useFocusTrap';

function DialogHarness() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState('');
  const onEscape = vi.fn();
  useFocusTrap(containerRef, true, onEscape);
  return (
    <div ref={containerRef}>
      <button type="button">关闭</button>
      <input
        aria-label="项目名"
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
    </div>
  );
}

describe('useFocusTrap', () => {
  it('opens on the text field and stays there after a character rebuilds the close callback', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return this.parentElement;
      },
    });
    try {
      render(<DialogHarness />);
      const input = screen.getByRole('textbox', { name: '项目名' });
      const closeButton = screen.getByRole('button', { name: '关闭' });
      expect(document.activeElement).toBe(input);
      fireEvent.change(input, { target: { value: 'a' } });
      expect(document.activeElement).toBe(input);
      expect(document.activeElement).not.toBe(closeButton);
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'offsetParent', original);
    }
  });
});

function NestedPortalHarness({ outer, inner }: { outer: () => void; inner: () => void }) {
  const drawer = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useFocusTrap(drawer, true, outer);
  useFocusTrap(dialog, true, inner);
  return (
    <>
      <div ref={drawer}>
        <button>Drawer</button>
      </div>
      <div ref={dialog}>
        <button>Portal dialog</button>
      </div>
    </>
  );
}

it('lets a portal dialog consume Escape before an underlying drawer', () => {
  const outer = vi.fn();
  const inner = vi.fn();
  render(<NestedPortalHarness outer={outer} inner={inner} />);
  const dialog = screen.getByRole('button', { name: 'Portal dialog' });
  dialog.focus();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(inner).toHaveBeenCalledOnce();
  expect(outer).not.toHaveBeenCalled();
  const drawer = screen.getByRole('button', { name: 'Drawer' });
  drawer.focus();
  fireEvent.keyDown(drawer, { key: 'Escape' });
  expect(outer).toHaveBeenCalledOnce();
});

it('restores the trigger after React autoFocus and a StrictMode effect replay', async () => {
  function Dialog() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <ModalPanel isOpen={open} title="Edit" onClose={() => setOpen(false)}>
          <input aria-label="Name" autoFocus />
        </ModalPanel>
      </>
    );
  }
  render(
    <StrictMode>
      <Dialog />
    </StrictMode>,
  );
  const trigger = screen.getByText('Open');
  trigger.focus();
  fireEvent.click(trigger);
  const field = screen.getByLabelText('Name');
  expect(document.activeElement).toBe(field);
  fireEvent.keyDown(field, { key: 'Escape' });
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it('dismisses an auto-focused modal on Escape before passive effects run', () => {
  function Prompt() {
    const [open, setOpen] = useState(true);
    useLayoutEffect(() => {
      const cancel = screen.getByRole('button', { name: 'Cancel' });
      expect(document.activeElement).toBe(cancel);
      cancel.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    }, []);
    return (
      <ModalPanel isOpen={open} title="Delete segment" onClose={() => setOpen(false)}>
        <button autoFocus>Cancel</button>
      </ModalPanel>
    );
  }
  render(<Prompt />);
  expect(screen.queryByRole('dialog', { name: 'Delete segment' })).toBeNull();
});
