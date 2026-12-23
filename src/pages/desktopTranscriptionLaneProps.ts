import type { timelinePlayback } from './desktopTimelinePlayback';
import type {
  MutableRefObject,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  RefObject,
} from 'react';
import type { SourceAlignmentGesture } from './desktopSourceAlignment';
import type { AlignmentDraft } from './desktopUntimedGroups';
import type { DesktopLayerView } from './useDesktopLayerView';
import type { LayerCreateActions, LayerStyleChange } from './DesktopTranscriptionLayerStyleMenu';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { SegmentMenuCallbacks } from './desktopTranscriptionSegmentMenu';
import type { Locale } from '../i18n';
import type { RouteLayer, RouteLink } from './desktopTranscriptionCreateRoute';
import type { LayerRowLayer } from './DesktopTranscriptionLayerRows';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import type { LayerCommandId } from './desktopTranscriptionLayerCommands';
import type { DesktopLayerDrag } from './useDesktopTranscriptionLayerDragController';
import type { SpeakerLaneChrome } from './desktopSpeakerLanes';
import type { DesktopPointTrackApi } from './useDesktopTranscriptionPointController';
import type { useDesktopTranscriptionEdgeController } from './useDesktopTranscriptionEdgeController';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
export type WaveSkip = (unitId: string, skip?: boolean, unitIds?: readonly string[]) => void;
export type WaveCreate = (
  event: ReactPointerEvent<HTMLElement>,
  msAt: (clientX: number) => number,
) => void;
export type HistoryGate = (
  show: (apply: ReturnType<typeof useDesktopTranscriptionEdgeController>['applyStack']) => void,
) => void;
export interface DesktopTranscriptionLaneProps extends SegmentMenuCallbacks {
  locale: Locale;
  alignmentPreview?: AlignmentDraft | undefined;
  sessionId: string | null;
  manuscriptId: string | null;
  layerId: string | null;
  projectUnits?: import('./desktopTranscriptionSpeakerFilter').PlaybackProjection | undefined;
  layers: readonly (RouteLayer & LayerRowLayer)[] | undefined;
  links: readonly RouteLink[] | undefined;
  view: DesktopLayerView;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  sourceUnits: readonly { id: string; startMs: number | null; endMs: number | null }[] | undefined;
  units: readonly DesktopPlaybackUnit[];
  hideIllustration?: boolean;
  hasAudio: boolean;
  duration: number;
  loadingOverview?: { url: string; width: number } | undefined;
  zoomPxPerSec: number;
  selectedUnitId: string | null;
  selectedUnitIds: readonly string[];
  bodyDraft: { unitId: string; text: string } | null;
  draftSource?: import('../desktop/useDesktopDraftChannel').DraftTextSource | undefined;
  onEditBody: (
    unitId: string,
    text: string,
    savedText: string,
    native?: import('../desktop/nativeTextEdit').NativeTextEdit,
  ) => void;
  onComposeBody: (composing: boolean) => void;
  onCommitBody: () => void;
  finishBodyEditFor?: readonly string[] | undefined;
  editRequest?: { layerId: string; unitId: string; nonce: string } | null;
  bodyDisabled?: boolean;
  onAddUntimed?: (layerId: string, unitId?: string) => void;
  addDisabled?: boolean;
  onNextBody?: (layerId: string, unitId: string, text: string, savedText: string) => void;
  onPreserveBody?: () => Promise<boolean>;
  timelineKeys?: ReturnType<typeof timelinePlayback>['keys'];
  atMaxZoom?: boolean;
  zoomToUnit?: (start: number, end: number) => void;
  revealTime?: (seconds: number) => void;
  onSelectUnit: (
    unit: DesktopPlaybackUnit,
    modifiers?: SelectionModifiers,
    seek?: boolean,
    row?: readonly DesktopPlaybackUnit[],
  ) => void;
  onSelectUnits: (units: readonly DesktopPlaybackUnit[]) => void;
  onClearSelection: () => void;
  onSeek: (seconds: number) => void;
  reload: () => Promise<unknown>;
  tierRootRef?: RefObject<HTMLDivElement | null>;
  tierRef: RefObject<HTMLDivElement | null>;
  timeWindow?: import('./desktopTimeWindow').TimeWindow | undefined;
  scrollLeftPx: number;
  waveCreateRef: MutableRefObject<WaveCreate | null>;
  waveCreateEnabled: boolean;
  filterActive?: boolean | undefined;
  viewRevision?: number | undefined;
  allLayers?: readonly (LayerRowLayer & RouteLayer)[] | undefined;
  waveSkipRef: MutableRefObject<WaveSkip | null>;
  waveDeleteRef: MutableRefObject<WaveSkip | null>;
  /** The waveform stage: a waveform drag draws its create preview here. */
  waveStage: HTMLElement | null;
  /** Right-click on a waveform segment overlay (the highlighted body sits above the region). */
  onWaveSegmentMenu: (unitId: string, x: number, y: number) => void;
  onStack?: (action: 'undo' | 'redo') => void;
  historyGate?: RefObject<HistoryGate | null>;
  segmentMenuRef?: RefObject<
    ReturnType<typeof useDesktopTranscriptionEdgeController>['openMenu'] | null
  >;
  paired?: boolean;
  pairedStatusHost?: HTMLDivElement | null;
  /** Runs `go` once the open body draft is saved or dropped (the leave guard). */
  onLeave: (go: () => void) => void;
  /** Layer id of an open recording. Folding it away must ask first. */
  openAudioLayerId?: string | null;
  /** A body editor opened on `layerId`'s text of `unitId`: bring back its stored draft. */
  onOpenBody: (
    layerId: string,
    unitId: string,
    savedText: string,
    current?: () => boolean,
  ) => Promise<boolean>;
  onLaneHeight?: (layerId: string, height: number) => void;
  onLayerStyle?: (layerId: string, change: LayerStyleChange) => void;
  loadOrthographies?: (
    languageId: string,
  ) => Promise<{ id: string; name: Record<string, string>; scriptTag: string }[]>;
  layerDrag?: DesktopLayerDrag;
  /** Symbolic layers offer the hosts command when this is set. */
  layerHosts?: boolean;
  onLayerCommand?: (layerId: string, command: LayerCommandId) => void;
  onConvert?: LayerCreateActions['onConvert'];
  onCreateLayer?: LayerCreateActions['onCreate'];
  onCreatePair?: LayerCreateActions['onCreatePair'];
  onSelectLayer?: (layerId: string) => void;
  audioTools?: (layerId: string, unitId: string) => ReactNode;
  onCreateTranscription: () => void;
  lanes?: SpeakerLaneChrome;
  pointsApi?: DesktopPointTrackApi;
  sourceAlign?:
    | {
        gesture: SourceAlignmentGesture | null;
        blockedReason: string | null;
        blockHistoryUndo: boolean;
      }
    | undefined;
}
