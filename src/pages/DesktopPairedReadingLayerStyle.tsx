import { useEffect, useState, type ReactNode } from 'react';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import type { Locale } from '../i18n';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import {
  DesktopLayerHeaderMenu,
  layerStyleFields,
  type LayerStyleChange,
  type LayerCreateActions,
} from './DesktopTranscriptionLayerStyleMenu';

import {
  layerCommandItems,
  type LayerCommandId,
  type LayerCommandDrag,
} from './desktopTranscriptionLayerCommands';
import { preferredMenuHost } from './desktopTranscriptionMenuContext';

export interface PairedLayerManagement {
  model: DesktopProjectRead;
  onCommand: (id: string, command: LayerCommandId) => void;
  loadOrthographies: NonNullable<
    React.ComponentProps<typeof DesktopLayerHeaderMenu>['loadOrthographies']
  >;
  create: LayerCreateActions;
  drag: LayerCommandDrag;
}

export function DesktopPairedReadingLayerStyle({
  layer,
  locale,
  onApply,
  onLeave,
  management,
  children,
  translation,
}: {
  layer: DesktopProjectRead['layers'][number] | undefined;
  locale: Locale;
  onApply: (id: string, change: LayerStyleChange) => void;
  onLeave: (go: () => void) => void;
  management: PairedLayerManagement;
  children: ReactNode;
  translation?: boolean;
}) {
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => setPlace(null), [layer?.id]);
  useEffect(() => {
    if (!place) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.desktop-tx-layer-menu')) return;
      setPlace(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setPlace(null);
    };
    window.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [place]);
  const fields = layerStyleFields(layer, locale);

  const commands =
    layer && place
      ? layerCommandItems({
          locale,
          layerId: layer.id,
          layers: management.model.layers,
          links: management.model.links,
          currentId: management.model.layerId,
          hosts: true,
          drag: management.drag,
        })
      : [];
  const host =
    layer && preferredMenuHost(management.model.layers, management.model.links, layer.id);
  return (
    <div
      className={
        translation
          ? 'desktop-paired-reading__target-header'
          : 'desktop-paired-reading__source-header'
      }
      onContextMenu={(event) => {
        if (!layer || event.defaultPrevented) return;
        event.preventDefault();
        const { clientX, clientY } = event;
        onLeave(() => setPlace({ x: clientX, y: clientY }));
      }}
      onKeyDown={(event) => {
        if (!layer || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')))
          return;
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        onLeave(() => setPlace({ x: box.left + 8, y: box.bottom }));
      }}
    >
      {children}
      {place && layer && fields && (
        <DesktopLayerHeaderMenu
          locale={locale}
          x={place.x}
          y={place.y}
          fields={fields}
          commands={commands}
          onCommand={(command) => {
            setPlace(null);
            management.onCommand(layer.id, command);
          }}
          create={{
            ...management.create,
            inputId: layer.id,
            onConvert: management.create.onConvert
              ? (id) => {
                  setPlace(null);
                  management.create.onConvert?.(id);
                }
              : undefined,
            hostId: host?.id ?? null,
            hostName: host ? layerLabel(host.name, locale, host.id) : '',
            onCreate: (kind, label) => {
              setPlace(null);
              management.create.onCreate(kind, label, layer.id);
            },
            onCreatePair: (kind, audioName, textName) => {
              setPlace(null);
              management.create.onCreatePair(kind, audioName, textName, layer.id);
            },
          }}
          loadOrthographies={management.loadOrthographies}
          onApply={(change) => onApply(layer.id, change)}
        />
      )}
    </div>
  );
}
