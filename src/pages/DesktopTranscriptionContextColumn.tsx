import {
  DesktopTranscriptionSpeakerDirectory,
  type SpeakerDirectoryProps,
} from './DesktopTranscriptionSpeakerDirectory';
import { useEffect, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, type Locale } from '../i18n';
import {
  DesktopTranscriptionLayerList,
  type ContextLayer,
  type ContextLink,
  type LayerHostsInput,
  type LayerListRequest,
} from './DesktopTranscriptionLayerList';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { DesktopLayerDrag } from './useDesktopTranscriptionLayerDragController';

interface ManuscriptItem {
  id: string;
  title: Record<string, string>;
}

export function DesktopTranscriptionContextColumn(props: {
  locale: Locale;
  speakerDirectory?: SpeakerDirectoryProps | undefined;
  manuscripts: readonly ManuscriptItem[];
  manuscriptId: string | null;
  layerId: string | null;
  layers: readonly ContextLayer[];
  links: readonly ContextLink[];
  layerError: string;
  onRenameLayer: (layerId: string, name: Record<string, string>) => void;
  onMoveLayer: (layerId: string, direction: 'up' | 'down') => void;
  onDeleteLayer: (
    layerId: string,
    mode: 'soft' | 'migrate' | 'purge',
    targetLayerId?: string,
  ) => void;
  onPreviewHosts?: (input: LayerHostsInput) => Promise<{
    removed: Array<{ hostLayerId: string; texts: number; drafts: number }>;
    blocked: boolean;
  } | null>;
  onSetHosts?: (input: LayerHostsInput) => void;
  onClearLayerError?: () => void;
  drag?: DesktopLayerDrag;
  layerRequest?: LayerListRequest | null;
  onSelectLayer: (layerId: string) => void;
  units: readonly DesktopPlaybackUnit[];
  durationLabel: string | null;
  speakerCount: number;
  selectedUnitId: string | null;
  onSelectManuscript: (manuscriptId: string) => void;
  onSelectUnit: (unitId: string) => void;
  onDetachRecording?: () => void;
}) {
  const [open, setOpen] = useState({
    manuscripts: false,
    layers: false,
    segments: false,
    speakers: false,
  });
  const aligning =
    featureFlags.desktopTranscriptionUntimedEnabled &&
    Boolean(props.durationLabel) &&
    props.units.some((unit) => unit.timed === false);
  useEffect(() => {
    if (aligning) setOpen((state) => (state.layers ? state : { ...state, layers: true }));
  }, [aligning]);
  useEffect(() => {
    if (props.layerRequest == null) return;
    setOpen((state) => ({ ...state, layers: true }));
  }, [props.layerRequest]);
  const sections = [
    {
      id: 'manuscripts' as const,
      icon: 'FileText' as const,
      label: t(props.locale, 'app.desktopTranscription.contextManuscripts'),
      meta: '',
      empty: t(props.locale, 'app.desktopTranscription.contextEmptyManuscripts'),
      rows: props.manuscripts.map((item) => ({
        id: item.id,
        time: '',
        primary: Object.values(item.title)[0] ?? item.id,
        secondary: item.id === props.manuscriptId ? (props.durationLabel ?? '—') : '—',
        current: item.id === props.manuscriptId,
        onSelect: () => props.onSelectManuscript(item.id),
      })),
    },
    {
      id: 'layers' as const,
      icon: 'Layers' as const,
      label: t(props.locale, 'app.desktopTranscription.contextLayers'),
      meta: String(props.layers.length),
      empty: '',
      rows: [],
    },
    {
      id: 'segments' as const,
      icon: 'Captions' as const,
      label: t(props.locale, 'app.desktopTranscription.contextSegments'),
      meta: String(props.units.length),
      empty: t(props.locale, 'app.desktopTranscription.contextEmptySegments'),
      rows: props.units.map((unit) => ({
        id: unit.id,
        time: unit.timed === false ? '' : formatCue(unit.startTime),
        primary: unit.text,
        secondary: '',
        current: unit.id === props.selectedUnitId,
        onSelect: () => props.onSelectUnit(unit.id),
      })),
    },
    {
      id: 'speakers' as const,
      icon: 'Users' as const,
      label: t(props.locale, 'app.desktopTranscription.contextSpeakers'),
      meta: props.speakerDirectory
        ? tf(
            props.locale,
            props.speakerDirectory.ids === null
              ? 'app.desktopTranscription.speakerAllSummary'
              : 'app.desktopTranscription.speakerFilterSummary',
            {
              count:
                props.speakerDirectory.ids === null
                  ? props.speakerDirectory.speakers.length + 1
                  : props.speakerDirectory.ids.length,
            },
          )
        : String(props.speakerCount),
      empty: '',
      rows: [],
    },
  ];

  return (
    <div className="desktop-tx-context">
      {sections.map((section) => {
        const expanded = open[section.id];
        return (
          <section
            key={section.id}
            className="desktop-tx-context__section"
            data-open={expanded ? 'true' : 'false'}
            data-section={section.id}
          >
            <div className="desktop-tx-context__head">
              <button
                type="button"
                className="desktop-tx-context__toggle"
                aria-expanded={expanded}
                onClick={() => setOpen((state) => ({ ...state, [section.id]: !state[section.id] }))}
              >
                <span className="desktop-tx-context__chevron" aria-hidden>
                  <JieyuIcon name="ChevronRight" />
                </span>
                <span className="desktop-tx-context__mark" aria-hidden>
                  <JieyuIcon name={section.icon} />
                </span>
                <span className="desktop-tx-context__label">{section.label}</span>
                <span className="desktop-tx-context__meta">{section.meta}</span>
              </button>
            </div>
            {expanded && section.id === 'layers' ? (
              <DesktopTranscriptionLayerList
                locale={props.locale}
                layers={props.layers}
                links={props.links}
                currentId={props.layerId}
                error={props.layerError}
                onSelect={props.onSelectLayer}
                onRename={props.onRenameLayer}
                onMove={props.onMoveLayer}
                onDelete={props.onDeleteLayer}
                {...(props.onPreviewHosts === undefined
                  ? {}
                  : { onPreviewHosts: props.onPreviewHosts })}
                {...(props.onSetHosts === undefined ? {} : { onSetHosts: props.onSetHosts })}
                {...(props.drag === undefined ? {} : { drag: props.drag })}
                {...(props.onClearLayerError === undefined
                  ? {}
                  : { onClearError: props.onClearLayerError })}
                {...(props.layerRequest === undefined ? {} : { request: props.layerRequest })}
              />
            ) : expanded && section.id === 'speakers' && props.speakerDirectory ? (
              <DesktopTranscriptionSpeakerDirectory {...props.speakerDirectory} />
            ) : expanded ? (
              section.rows.length === 0 ? (
                section.empty.length > 0 ? (
                  <p className="desktop-tx-context__empty">{section.empty}</p>
                ) : null
              ) : (
                <ul className="desktop-tx-context__rows">
                  {section.rows.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        className="desktop-tx-context__row"
                        aria-current={row.current ? 'true' : undefined}
                        onClick={row.onSelect}
                      >
                        {row.time.length > 0 ? (
                          <span className="desktop-tx-context__time">{row.time}</span>
                        ) : null}
                        <span className="desktop-tx-context__name">{row.primary}</span>
                        <span className="desktop-tx-context__aside">{row.secondary}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
            {section.id === 'manuscripts' && expanded && props.onDetachRecording ? (
              <button
                type="button"
                className="desktop-tx-context__row"
                onClick={props.onDetachRecording}
              >
                {t(props.locale, 'app.desktopTranscription.detachRecording')}
              </button>
            ) : null}
          </section>
        );
      })}
      {featureFlags.desktopTranscriptionUntimedEnabled &&
      props.durationLabel &&
      props.units.some((unit) => unit.timed === false) ? (
        <section className="desktop-tx-alignment-progress">
          <h3>{t(props.locale, 'app.desktopTranscription.alignmentProgress')}</h3>
          <span>
            {props.units.filter((unit) => unit.timed !== false).length} / {props.units.length}
          </span>
          <progress
            aria-label={t(props.locale, 'app.desktopTranscription.alignmentProgress')}
            max={props.units.length}
            value={props.units.filter((unit) => unit.timed !== false).length}
          />
        </section>
      ) : null}
    </div>
  );
}

function formatCue(seconds: number): string {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}
