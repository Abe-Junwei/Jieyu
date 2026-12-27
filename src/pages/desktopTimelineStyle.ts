import type { CSSProperties } from 'react';
import type { LayerRowLayer } from './DesktopTranscriptionLayerRows';
import { desktopAnnotationStyle, desktopSegmentMetrics } from '../utils/layerDisplayStyle';
export function annotationStyle(layer: LayerRowLayer): CSSProperties | undefined {
  const style = desktopAnnotationStyle({
    displayFont: layer.displayFont ?? layer.orthographyFont ?? null,
    ...(layer.displayFontSize === undefined ? {} : { displayFontSize: layer.displayFontSize }),
    ...(layer.displayBold === undefined ? {} : { displayBold: layer.displayBold }),
    ...(layer.displayItalic === undefined ? {} : { displayItalic: layer.displayItalic }),
    ...(layer.orthographyScriptTag === undefined ? {} : { scriptTag: layer.orthographyScriptTag }),
    ...(layer.languageId === undefined ? {} : { languageId: layer.languageId }),
  });
  if (typeof style.fontSize === 'string')
    style.fontSize = `var(--tx-widget-preview-font, ${style.fontSize})`;
  return { ...desktopSegmentMetrics(layer.displayFontSize ?? 14).css, ...style };
}

export function mainAnnotationStyle(
  layers: readonly LayerRowLayer[] | undefined,
  layerId: string | null,
): CSSProperties | undefined {
  const layer = layers?.find((item) => item.id === layerId);
  return layer === undefined ? undefined : annotationStyle(layer);
}

/** The track clips negative time. Keep the frame and handles on the time axis,
 * but start the text and inline editor at the recording boundary. */
export function projectedCardStyle(
  style: CSSProperties | undefined,
  timed: { startTime: number; endTime: number } | null,
  zoomPxPerSec: number,
): { layerStyle?: CSSProperties } {
  if (timed && timed.startTime < 0 && timed.endTime > 0) {
    // The add-paragraph button can narrow the editor without moving time zero.
    const inset =
      zoomPxPerSec > 0
        ? `${-timed.startTime * zoomPxPerSec}px`
        : `${(-timed.startTime / (timed.endTime - timed.startTime)) * 100}%`;
    return { layerStyle: { ...style, '--tx-before-zero': inset } as CSSProperties };
  }
  return style === undefined ? {} : { layerStyle: style };
}
