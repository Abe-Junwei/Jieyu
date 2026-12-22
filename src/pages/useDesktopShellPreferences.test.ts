// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { APPEARANCE_KEY, type Appearance } from '../utils/desktopAppearance';
import { persistUiFontScalePreference } from '../utils/panelAdaptiveLayout';
import { useDesktopShellPreferences } from './useDesktopShellPreferences';

afterEach(() => {
  cleanup();
  persistUiFontScalePreference({ mode: 'auto', manualScale: 1 });
  localStorage.clear();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-appearance');
});
it.each(['ink', 'qing'] as Appearance[])(
  'shares one manual scale with portals and restores auto in %s',
  (appearance) => {
    localStorage.setItem(APPEARANCE_KEY, appearance);
    const style = document.documentElement.style;
    const value = () => style.getPropertyValue('--ui-font-scale');
    style.setProperty('--ui-font-scale', '1.05');
    const { result, unmount } = renderHook(useDesktopShellPreferences);
    expect(value()).toBe('1.05');
    act(() => result.current.handleFontScaleChange(1.4));
    expect(value()).toBe('1.4');
    act(() => result.current.appearanceControl.select(appearance === 'ink' ? 'qing' : 'ink'));
    expect(value()).toBe('1.4');
    act(() => result.current.handleFontScaleModeChange('auto'));
    expect(value()).toBe('1.05');
    act(() => result.current.handleFontScaleChange(1.25));
    expect(value()).toBe('1.25');
    unmount();
    expect(value()).toBe('1.05');
  },
);
