function enabled(value: string | undefined, fallback: boolean) {
  if (/^(1|true)$/i.test(value?.trim() ?? '')) return true;
  if (/^(0|false)$/i.test(value?.trim() ?? '')) return false;
  return fallback;
}

const legacy = process.env.VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED;
export const silentVideo = enabled(
  process.env.VITE_DESKTOP_SILENT_VIDEO_ENABLED,
  enabled(legacy, true),
);
export const videoFrames = enabled(
  process.env.VITE_DESKTOP_VIDEO_FRAMES_ENABLED,
  enabled(legacy, true),
);
export const videoProxy = enabled(legacy, false);
