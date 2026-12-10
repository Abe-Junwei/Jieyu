/** Shared by the renderer, main process, and desktop flow tests. */
export function sourceAlignmentFlagEnabled(raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase();
  return value !== 'false' && value !== '0';
}
