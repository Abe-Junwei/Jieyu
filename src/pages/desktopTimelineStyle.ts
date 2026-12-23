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
