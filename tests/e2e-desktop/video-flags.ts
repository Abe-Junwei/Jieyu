function enabled(value: string | undefined, fallback: boolean) {
  if (/^(1|true)$/i.test(value?.trim() ?? '')) return true;
  if (/^(0|false)$/i.test(value?.trim() ?? '')) return false;
  return fallback;
}

export const videoProxy = enabled(process.env.VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED, false);
