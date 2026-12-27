import { callDesktopSession } from '../db/desktop/desktopCall';

// Exercise the same desktop writes for the CLI protocol and packaged smoke tests.
export async function seedCliMedia(
  sessionId: string,
  manuscriptId: string,
  layerId: string,
  unitId: string,
  bytes: Buffer,
) {
  const { textId } = callDesktopSession(sessionId, 'units.record.get', {
    unitId,
    textLayerId: layerId,
  }) as { textId: string };
  callDesktopSession(sessionId, 'notes.create', {
    anchor: { kind: 'unit', unitId },
    content: { und: 'Unit note' },
  });
  callDesktopSession(sessionId, 'notes.create', {
    anchor: { kind: 'unit_text', unitTextId: textId },
    content: { und: 'Body note' },
  });
  const pointLayer = callDesktopSession(sessionId, 'layers.create', {
    manuscriptId,
    key: 'event',
    name: { und: 'Event' },
    tierType: 'time-aligned',
    contentType: 'point',
  }) as { id: string };
  for (const timeMs of [400, 500])
    callDesktopSession(sessionId, 'points.create', {
      layerId: pointLayer.id,
      label: 'Marker ' + timeMs,
      timeMs,
    });
  const { audioLayerId } = callDesktopSession(sessionId, 'recordings.createPair', {
    hostLayerId: layerId,
    kind: 'voice',
    audioName: { und: 'CLI voice' },
    textName: { und: 'CLI text' },
  }) as { audioLayerId: string };
  const { audioId, fileId } = (await callDesktopSession(sessionId, 'recordings.attach', {
    unitId,
    layerId: audioLayerId,
    mimeType: 'audio/wav',
    bytes,
    operationId: 'cli-recording',
  })) as { audioId: string; fileId: string };
  return { audioLayerId, audioId, fileId, pointLayerId: pointLayer.id };
}
