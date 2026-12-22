import { useDraftSelector, type DraftTextSource } from '../desktop/useDesktopDraftChannel';
import { useSpeakerMenuSnapshot } from './useSpeakerMenuSnapshot';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { PanelButton } from '../components/ui/PanelButton';
import { useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DesktopTranscriptionStatusHost } from '../components/transcription/DesktopTranscriptionStatusBar';
import { featureFlags } from '../ai/config/featureFlags';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import {
  transcriptionSpeakerMenuItem,
  type TranscriptionSpeakerMenu,
} from './desktopTranscriptionSpeakerMenuItem';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, tf, type DictKey, type Locale } from '../i18n';
import type { UnitDeletePreview } from '../app/desktopProjectReadPageAccess';
import type { TimeEdge, edgeFocusKind } from './desktopTranscriptionEdge';
import type { TimeConflict } from './desktopTranscriptionEdgeSession';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';

const EDGE_FOCUS: Record<ReturnType<typeof edgeFocusKind>, DictKey> = {
  start: 'app.desktopTranscription.edgeFocusStart',
  end: 'app.desktopTranscription.edgeFocusEnd',
  sharedNext: 'app.desktopTranscription.edgeFocusSharedNext',
  sharedPrev: 'app.desktopTranscription.edgeFocusSharedPrev',
};

const DELETE_COUNTS: Record<
  Exclude<keyof UnitDeletePreview, 'fingerprint' | 'sharedSpelling'>,
  DictKey
> = {
  linkedTexts: 'app.desktopTranscription.deleteCount.linkedTexts',
  tokens: 'app.desktopTranscription.deleteCount.tokens',
  morphemes: 'app.desktopTranscription.deleteCount.morphemes',
  notes: 'app.desktopTranscription.deleteCount.notes',
  lexemeLinks: 'app.desktopTranscription.deleteCount.lexemeLinks',
  analysisCandidates: 'app.desktopTranscription.deleteCount.analysisCandidates',
  customFieldValues: 'app.desktopTranscription.deleteCount.customFieldValues',
  drafts: 'app.desktopTranscription.deleteCount.drafts',
  receptionRecords: 'app.desktopTranscription.deleteCount.receptionRecords',
};

export function DesktopTranscriptionEdgeChrome(props: {
  locale: Locale;
  footer?: ReactNode;
  place: { index: number; total: number } | null;
  start: string;
  end: string;
  /** A display-only span has no stored time to show. */
  hideTimes?: boolean;
  saved: boolean;
  draftSource?: DraftTextSource | undefined;
  selectedTextKey?: string | undefined;
  selectedText?: string | undefined;
  hasMedia: boolean;
  tip: { text: string; x: number; y: number } | null;
  edgeFocus: ReturnType<typeof edgeFocusKind> | null;
  conflicts: Record<TimeEdge, TimeConflict | null>;
  stale: { action: 'undo' | 'redo' } | null;
  menu: {
    x: number;
    y: number;
    layerName?: string;
    sub?: true;
    canLink: boolean;
    paired?: boolean;
    skipped: boolean;
    targetCount?: number;
    invalidTargets?: boolean;
    audio?: boolean;
    canClearText?: boolean;
  } | null;
  deletePrompt: {
    error?: string;
    unitIds: string[];
    counts: UnitDeletePreview;
    textLayerId?: string;
  } | null;
  onRebase: (edge: TimeEdge) => void;
  onDiscardDraft: (edge: TimeEdge) => void;
  onDropStale: () => void;
  onEdit: (edge: TimeEdge, value: string) => void;
  onFlush: (edge: TimeEdge) => void;
  onCloseMenu: () => void;
  onLink: () => void;
  onClearText: () => void;
  onToggleSkip: (skip?: boolean) => void;
  onAskDelete: () => void;
  onAskAssociateAsset?: () => void;
  onAskSplit?: () => void;
  onAskAssign?: () => void;
  onAskClearTime?: () => void;
  splitDisabledReason?: string | undefined;
  canMerge?: boolean;
  onAskMerge?: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  metadataItems?: ContextMenuItem[] | undefined;
  speakers?: TranscriptionSpeakerMenu;
}) {
  const { locale } = props;
  const dirty = useDraftSelector(
    props.draftSource,
    (draft) =>
      draft !== null && draft.unitId === props.selectedTextKey && draft.text !== props.selectedText,
  );
  const speakers = useSpeakerMenuSnapshot(props.menu, props.speakers);

  const host = useContext(DesktopTranscriptionStatusHost);
  const controls = (
    <>
      {props.place === null && props.footer ? (
        <div className="desktop-tx-status" data-testid="desktop-text-axis-status">
          {props.hasMedia ? null : (
            <span>{t(locale, 'app.desktopTranscription.noMediaLinked')}</span>
          )}
          {props.footer}
        </div>
      ) : null}
      {props.place === null ? null : (
        <div className="desktop-tx-status" data-testid="desktop-edge-status">
          {props.hideTimes ? null : (
            <>
              <input
                className="input desktop-tx-time"
                aria-label={t(locale, 'app.desktopTranscription.timeStart')}
                value={props.start}
                onChange={(event) => props.onEdit('start', event.target.value)}
                onBlur={() => props.onFlush('start')}
              />
              <span aria-hidden="true">{'\u2013'}</span>
              <input
                className="input desktop-tx-time"
                aria-label={t(locale, 'app.desktopTranscription.timeEnd')}
                value={props.end}
                onChange={(event) => props.onEdit('end', event.target.value)}
                onBlur={() => props.onFlush('end')}
              />
            </>
          )}
          {props.saved || dirty ? (
            <span>{t(locale, 'app.desktopTranscription.draftSaved')}</span>
          ) : null}
          {props.hasMedia ? null : (
            <span>{t(locale, 'app.desktopTranscription.noMediaLinked')}</span>
          )}
          {props.edgeFocus === null ? null : (
            <span className="desktop-tx-status__focus" data-testid="desktop-edge-focus">
              {t(locale, EDGE_FOCUS[props.edgeFocus])}
            </span>
          )}
          {(['start', 'end'] as const).map((edge) => {
            const conflict = props.conflicts[edge];
            if (conflict === null) return null;
            return (
              <div
                key={edge}
                className="desktop-tx-conflict"
                role="group"
                aria-label={t(
                  locale,
                  edge === 'start'
                    ? 'app.desktopTranscription.timeStart'
                    : 'app.desktopTranscription.timeEnd',
                )}
              >
                <span>
                  {tf(locale, 'app.desktopTranscription.draftConflictCurrent', {
                    time: formatPlaybackTime(conflict.currentMs / 1000),
                  })}
                </span>
                <span>
                  {tf(locale, 'app.desktopTranscription.draftConflictInput', {
                    raw: conflict.rawInput,
                  })}
                </span>
                <PanelButton type="button" onClick={() => props.onRebase(edge)}>
                  {t(locale, 'app.desktopTranscription.draftConflictRebase')}
                </PanelButton>
                <PanelButton type="button" onClick={() => props.onDiscardDraft(edge)}>
                  {t(locale, 'app.desktopTranscription.draftConflictDiscard')}
                </PanelButton>
              </div>
            );
          })}
          {props.footer}
        </div>
      )}
    </>
  );
  return (
    <>
      {host === null ? controls : host.target ? createPortal(controls, host.target) : null}
      {props.stale === null ? null : (
        <div className="desktop-tx-stale" role="alert" data-testid="desktop-edge-stale">
          <span>{t(locale, 'app.desktopTranscription.edgeStale')}</span>
          <PanelButton type="button" onClick={props.onDropStale}>
            {t(
              locale,
              props.stale.action === 'undo'
                ? 'app.desktopTranscription.dropUndo'
                : 'app.desktopTranscription.dropRedo',
            )}
          </PanelButton>
        </div>
      )}
      {props.tip === null ? null : (
        <div className="desktop-tx-snap" style={{ left: props.tip.x, top: props.tip.y }}>
          {props.tip.text}
        </div>
      )}
      {props.menu === null ? null : (
        <ContextMenu
          x={props.menu.x}
          y={props.menu.y}
          items={edgeMenuItems(props, speakers)}
          onClose={props.onCloseMenu}
          appearance="desktop-transcription"
        />
      )}
      {props.deletePrompt === null ? null : (
        <ModalPanel
          hideCloseButton
          isOpen
          compact
          className="desktop-tx-delete"
          closeLabel={t(locale, 'app.desktopTranscription.cancel')}
          onClose={props.onCancelDelete}
          title={t(
            locale,
            props.deletePrompt.textLayerId === undefined
              ? 'app.desktopTranscription.deleteSegment'
              : 'app.desktopTranscription.clearConfirm',
          )}
          footer={
            <>
              <PanelButton type="button" variant="danger" onClick={props.onConfirmDelete}>
                {props.deletePrompt.textLayerId !== undefined
                  ? t(locale, 'app.desktopTranscription.clearAction')
                  : props.deletePrompt.unitIds.length > 1
                    ? tf(locale, 'app.desktopTranscription.deleteConfirmMany', {
                        count: props.deletePrompt.unitIds.length,
                      })
                    : t(locale, 'app.desktopTranscription.deleteConfirm')}
              </PanelButton>
              <PanelButton autoFocus type="button" onClick={props.onCancelDelete}>
                {t(locale, 'app.desktopTranscription.cancel')}
              </PanelButton>
            </>
          }
        >
          <p>
            {props.deletePrompt.textLayerId !== undefined
              ? t(locale, 'app.desktopTranscription.clearExplain')
              : props.deletePrompt.unitIds.length > 1
                ? tf(
                    locale,
                    Object.values(props.deletePrompt.counts).some(
                      (count) => typeof count === 'number' && count > 0,
                    )
                      ? 'app.desktopTranscription.deleteBodyMany'
                      : 'app.desktopTranscription.deleteBodyManySolo',
                    {
                      count: props.deletePrompt.unitIds.length,
                    },
                  )
                : t(
                    locale,
                    Object.values(props.deletePrompt.counts).some(
                      (count) => typeof count === 'number' && count > 0,
                    )
                      ? 'app.desktopTranscription.deleteBody'
                      : 'app.desktopTranscription.deleteBodySolo',
                  )}
          </p>
          {props.deletePrompt.textLayerId === undefined &&
            props.deletePrompt.counts.sharedSpelling && (
              <p>{t(locale, 'app.desktopTranscription.deleteSharedSpelling')}</p>
            )}
          {props.deletePrompt.error && (
            <PanelFeedback level="error" role="alert">
              {props.deletePrompt.error}
            </PanelFeedback>
          )}
          <DeleteCounts locale={locale} counts={props.deletePrompt.counts} />
        </ModalPanel>
      )}
    </>
  );
}

function DeleteCounts(props: { locale: Locale; counts: UnitDeletePreview }) {
  const shown = (Object.keys(DELETE_COUNTS) as (keyof typeof DELETE_COUNTS)[]).filter(
    (key) => props.counts[key] > 0,
  );
  if (shown.length === 0) return null;
  return (
    <ul className="desktop-tx-delete__counts">
      {shown.map((key) => (
        <li key={key}>{tf(props.locale, DELETE_COUNTS[key], { count: props.counts[key] })}</li>
      ))}
    </ul>
  );
}

function edgeMenuItems(
  props: Parameters<typeof DesktopTranscriptionEdgeChrome>[0],
  speakers: TranscriptionSpeakerMenu | undefined,
): ContextMenuItem[] {
  const { menu, locale } = props;
  if (!menu) return [];
  const count = menu.targetCount ?? 1;
  const batch = featureFlags.desktopTranscriptionBatchEditingEnabled && count > 1;
  const items: ContextMenuItem[] = [];
  const invalid = menu.invalidTargets === true;
  const scopeReason = invalid ? t(locale, 'app.desktopTranscription.menuMixedScope') : undefined;
  const related = menu.layerName !== undefined && menu.sub !== true;
  if (!invalid && count === 1 && menu.canLink)
    items.push({
      label: t(locale, 'app.desktopTranscription.linkBoundary'),
      onClick: props.onLink,
    });
  items.push({
    label: batch
      ? tf(
          locale,
          menu.skipped
            ? 'app.desktopTranscription.resumeSelected'
            : 'app.desktopTranscription.skipSelected',
          { count },
        )
      : t(
          locale,
          related
            ? menu.skipped
              ? 'app.desktopTranscription.menuSegmentResume'
              : 'app.desktopTranscription.menuSegmentSkip'
            : menu.skipped
              ? 'transcription.wave.unskipProcessing'
              : 'transcription.wave.skipProcessing',
        ),
    disabled: invalid,
    disabledReason: scopeReason,
    onClick: () => props.onToggleSkip(!menu.skipped),
  });
  if (menu.layerName !== undefined && !menu.audio && !invalid && menu.canClearText === true)
    items.push({
      label: tf(locale, 'app.desktopTranscription.clearLayerText', { layer: menu.layerName }),
      onClick: props.onClearText,
    });
  items.push(...(props.metadataItems ?? []));
  if (props.onAskAssociateAsset && count === 1 && !invalid && !menu.audio)
    items.push({
      label: t(locale, 'app.assets.associate'),
      onClick: props.onAskAssociateAsset,
    });
  if (speakers)
    items.push(
      transcriptionSpeakerMenuItem(locale, {
        ...speakers,
        owningSegment: related,
        disabledReason: scopeReason,
      }),
    );
  if (!menu.audio && (menu.layerName === undefined || menu.sub === true)) {
    const showAlignment = !menu.paired || menu.layerName === undefined;
    if (showAlignment && props.onAskClearTime && !invalid && count === 1)
      items.push({
        label: t(locale, 'app.desktopTranscription.clearAlignment'),
        onClick: props.onAskClearTime,
        separatorBefore: true,
      });
    if (showAlignment && props.onAskAssign && !invalid && count === 1)
      items.push({
        label: t(locale, 'app.desktopTranscription.assignTime'),
        onClick: props.onAskAssign,
        separatorBefore: true,
      });
    if (!menu.paired && props.onAskSplit && !invalid && count === 1 && !props.splitDisabledReason)
      items.push({
        label: t(locale, 'app.desktopTranscription.splitSegment'),
        onClick: props.onAskSplit,
        separatorBefore: true,
      });
    if (props.onAskMerge)
      items.push({
        label: batch
          ? tf(locale, 'app.desktopTranscription.mergeSelected', { count })
          : t(locale, 'app.desktopTranscription.mergeNext'),
        disabled: invalid || props.canMerge !== true,
        disabledReason:
          scopeReason ??
          (props.canMerge !== true
            ? t(locale, 'app.desktopTranscription.menuMergeUnavailable')
            : undefined),
        onClick: props.onAskMerge,
        shortcut: '⌘M',
      });
    items.push({
      danger: true,
      disabled: invalid,
      disabledReason: scopeReason,
      label:
        count > 1
          ? tf(locale, 'app.desktopTranscription.deleteSelected', { count })
          : t(
              locale,
              menu.sub
                ? 'app.desktopTranscription.deleteSubSegment'
                : 'app.desktopTranscription.deleteSegment',
            ),
      onClick: props.onAskDelete,
      separatorBefore: true,
    });
  }
  return items;
}
