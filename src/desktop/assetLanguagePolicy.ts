// The stored media kind can be "audio" even for a video container.
// An unavailable preview must not turn a media item into a document.
export function allowsAssetOrthography(info: {
  kind: string;
  mimeType: string;
  declaredMimeType?: string;
  previewKind: string | null;
}) {
  return (
    info.kind !== 'audio' &&
    info.previewKind !== 'audio' &&
    info.previewKind !== 'video' &&
    !/^(audio|video)\//i.test(info.declaredMimeType ?? info.mimeType)
  );
}
