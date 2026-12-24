import type { Input, WebContents } from 'electron';

// On macOS, Edit > Undo/Redo and renderer history share ⌘Z/⇧⌘Z. Leave keydown
// and its default text-edit action intact, but skip the menu's second dispatch.
export function routeHistoryKeys(contents: WebContents, hasHistory: () => boolean) {
  let bypass = false;
  function set(next: boolean) {
    if (next === bypass) return;
    contents.setIgnoreMenuShortcuts(next);
    bypass = next;
  }
  contents.on('before-input-event', (_event, input: Input) => {
    set(
      input.type === 'keyDown' &&
        input.meta &&
        !input.control &&
        !input.alt &&
        !input.isComposing &&
        input.key.toLowerCase() === 'z' &&
        hasHistory(),
    );
  });
  contents.on('blur', () => set(false));
}
