// The five controls share the height with the waveform, spectrum and playhead.
// Only vertical chrome changes. Time-to-pixel conversion stays in the viewport.
export function desktopWaveGeometry(fontScale: number) {
  const scale = Math.max(1, fontScale);
  const row = Math.round(32 * scale);
  const gap = Math.round(4 * scale);
  return { row, gap, height: Math.max(224, 16 + 5 * row + 4 * gap) };
}
