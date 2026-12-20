/** Last whole millisecond inside the original. 1.001 * 1000 can fall just below 1001. */
export function proofDurationMs(seconds: number) {
  const ms = Math.floor(seconds * 1000);
  if (ms / 1000 > seconds) return ms - 1;
  return (ms + 1) / 1000 <= seconds ? ms + 1 : ms;
}
