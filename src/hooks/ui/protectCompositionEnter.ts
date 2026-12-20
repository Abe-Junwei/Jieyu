import type { KeyboardEvent } from 'react';

export function protectCompositionEnter(event: KeyboardEvent) {
  if (
    event.key === 'Enter' &&
    (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
  ) {
    event.preventDefault();
    event.stopPropagation();
  }
}
