import { featureFlags } from '../ai/config/featureFlags';
import { SegmentPeopleChoices, personLabel } from './SegmentPeopleChoices';
import { PanelButton } from '../components/ui/PanelButton';
import { useEffect, useId, useRef, useState } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, type Locale } from '../i18n';
import type {
  SegmentCertainty,
  SegmentFilterCriteria,
  SegmentFilterResult,
  SegmentNoteChoice,
} from './desktopSegmentFilter';

interface FilterLayer {
  id: string;
  name: Record<string, string>;
  contentType: string;
  sortOrder?: number;
}
interface FilterLink {
  layerId: string;
  hostLayerId: string;
  isPreferred: boolean;
}

interface SegmentSummary {
  hitCount: number;
  totalCount: number;
  showRatio: boolean;
  staleCount: number;
  shownCount: number | null;
  getGroups: () => SegmentFilterResult['groups'];
}

export function shownSegmentCount(result: SegmentFilterPanelProps['result']) {
  if (!result) return null;
  return 'shownCount' in result ? result.shownCount : (result.shownUnitIds?.length ?? null);
}

export interface SegmentFilterPanelProps {
  locale: Locale;
  criteria: SegmentFilterCriteria;
  result: SegmentFilterResult | SegmentSummary | null;
  notesStatus: 'loading' | 'error' | 'ready';
  layers: readonly FilterLayer[];
  links: readonly FilterLink[];
  mainLayerId: string | null;
  speakers: readonly { id: string; name: string; code?: string }[];
  recipientCounts?: ReadonlyMap<string | null, number>;
  speakerCounts?: ReadonlyMap<string | null, number>;
  onCriteria: (criteria: SegmentFilterCriteria) => void;
  onRefresh: () => void;
  onClear: () => void;
  onRetryNotes: () => void;
  onExpand?: () => void;
}

const CERTAINTY: readonly SegmentCertainty[] = [
  'certain',
  'uncertain',
  'not_understood',
  'unmarked',
];

function layerTitle(name: Record<string, string>, id: string): string {
  return name.und ?? name.zh ?? Object.values(name)[0] ?? id;
}

function toggleMember<T>(values: readonly T[] | null, value: T): T[] | null {
  const current = values ?? [];
  const next = current.includes(value)
    ? current.filter((item) => item !== value)
    : [...current, value];
  return next.length === 0 ? null : next;
}

export function structureFilter(applied: boolean, clear: () => void) {
  return { filterActive: applied, clearFilter: clear };
}

export function segmentFilterBindings(
  view: Pick<
    SegmentFilterPanelProps,
    'criteria' | 'notesStatus' | 'speakerCounts' | 'recipientCounts'
  > & { result: SegmentFilterResult | null },
  speakers: SegmentFilterPanelProps['speakers'],
  actions: Pick<SegmentFilterPanelProps, 'onCriteria' | 'onRefresh' | 'onClear' | 'onRetryNotes'>,
) {
  const { criteria, notesStatus, speakerCounts, recipientCounts, result } = view;
  return {
    criteria,
    notesStatus,
    ...(speakerCounts ? { speakerCounts } : {}),
    ...(recipientCounts ? { recipientCounts } : {}),
    speakers,
    ...actions,
    result: result && {
      hitCount: result.hitCount,
      totalCount: result.totalCount,
      showRatio: result.showRatio,
      staleCount: result.staleUnitIds.length,
      shownCount: result.shownUnitIds?.length ?? null,
      getGroups: () => result.groups,
    },
  };
}

/** Search row, layer menu, filter popover, and criterion chips for one manuscript. */
export function DesktopTranscriptionSegmentFilter(props: SegmentFilterPanelProps) {
  const [menu, setMenu] = useState<'layers' | 'filters' | null>(null);
  const [queryDraft, setQueryDraft] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const pendingFocus = useRef(false);
  const listId = useId();
  const notesBlocked = (props.criteria.notes?.length ?? 0) > 0 && props.notesStatus !== 'ready';
  const recipients = featureFlags.desktopInterlocutorsEnabled
    ? (props.criteria.recipients ?? null)
    : null;
  const filterCount =
    (recipients?.length ?? 0) +
    (props.criteria.speakers?.length ?? 0) +
    (props.criteria.certainty?.length ?? 0) +
    (props.criteria.notes?.length ?? 0);
  const layers =
    menu !== 'layers' && props.criteria.layers === null
      ? []
      : props.layers
          .filter((layer) => layer.contentType !== 'point')
          .map((layer) => ({
            id: layer.id,
            name: layerTitle(layer.name, layer.id),
            sortOrder: layer.sortOrder ?? 0,
            hostLayerId:
              props.links.find((link) => link.layerId === layer.id && link.isPreferred)
                ?.hostLayerId ??
              props.links.find((link) => link.layerId === layer.id)?.hostLayerId ??
              null,
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  const mainId = props.mainLayerId ?? layers[0]?.id ?? null;
  const independent = new Set(
    layers
      .filter((layer) => layer.hostLayerId === null && layer.id !== mainId)
      .map((layer) => layer.id),
  );
  const selectedIndependent = props.criteria.layers?.find((id) => independent.has(id)) ?? null;
  const mainName = layers.find((layer) => layer.id === mainId)?.name ?? '';
  const extra = (props.criteria.layers ?? []).filter(
    (id) => id !== mainId && !independent.has(id),
  ).length;
  const layerLabel =
    props.criteria.layers === null
      ? t(props.locale, 'app.desktopTranscription.segmentAllLayers')
      : selectedIndependent
        ? (layers.find((layer) => layer.id === selectedIndependent)?.name ?? selectedIndependent)
        : extra > 0
          ? tf(props.locale, 'app.desktopTranscription.segmentLayerCount', {
              name: mainName,
              count: extra,
            })
          : mainName;
  const { onExpand } = props;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f' || event.altKey || event.shiftKey) return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      onExpand?.();
      const input = searchRef.current;
      if (input !== null && input.closest('[hidden]') === null) input.focus();
      else pendingFocus.current = true;
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenu(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [onExpand]);
  useEffect(() => {
    if (!pendingFocus.current) return;
    const input = searchRef.current;
    if (input === null || input.closest('[hidden]') !== null) return;
    pendingFocus.current = false;
    input.focus();
  });
  useEffect(() => {
    if (!composing.current) setQueryDraft(null);
  }, [props.criteria.query]);
  useEffect(() => {
    if (menu === null) return;
    const root = rootRef.current;
    const popup = root?.querySelector<HTMLElement>('.desktop-tx-segment__menu');
    const anchor = root?.querySelector<HTMLElement>(
      menu === 'filters' ? '.desktop-tx-segment__funnel' : '.desktop-tx-segment__layers',
    );
    if (!popup || !anchor) return;
    if (typeof popup.showPopover === 'function') popup.showPopover();
    else popup.removeAttribute('popover');
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8))}px`;
      popup.style.top = `${Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - popup.offsetHeight - 8))}px`;
    };
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [menu]);
  const patch = (next: Partial<SegmentFilterCriteria>) =>
    props.onCriteria({ ...props.criteria, ...next });
  const chooseLayer = (id: string | null) => {
    if (id === null || (independent.has(id) && selectedIndependent === id)) {
      patch({ layers: null });
      setMenu(null);
      return;
    }
    if (independent.has(id)) {
      patch({ layers: [id] });
      setMenu(null);
      return;
    }
    const dependents = new Set(
      layers.filter((layer) => layer.hostLayerId !== null).map((layer) => layer.id),
    );
    const base = selectedIndependent ? [] : (props.criteria.layers ?? []);
    const next = base.includes(id)
      ? base.filter((item) => item !== id && dependents.has(item))
      : [...base.filter((item) => dependents.has(item)), id];
    patch({
      layers:
        next.length === 0 || mainId === null
          ? null
          : [mainId, ...next.filter((item) => item !== mainId)],
    });
  };

  return (
    <div
      className="desktop-tx-segment panel-design-match-content"
      ref={rootRef}
      data-testid="desktop-segment-filter"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || menu === null) return;
        event.preventDefault();
        event.stopPropagation();
        const name = menu === 'filters' ? 'funnel' : 'layers';
        setMenu(null);
        rootRef.current?.querySelector<HTMLButtonElement>(`.desktop-tx-segment__${name}`)?.focus();
      }}
    >
      <div className="desktop-tx-segment__search">
        <label className="desktop-tx-segment__query">
          <JieyuIcon name="Search" />
          <input
            ref={searchRef}
            type="search"
            className="panel-input"
            aria-label={t(props.locale, 'app.desktopTranscription.segmentSearch')}
            placeholder={t(props.locale, 'app.desktopTranscription.segmentSearch')}
            value={queryDraft ?? props.criteria.query}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              setQueryDraft(null);
              patch({ query: event.currentTarget.value });
            }}
            onChange={(event) => {
              const next = event.target.value;
              if (composing.current) {
                setQueryDraft(next);
                return;
              }
              setQueryDraft(null);
              if (next !== props.criteria.query) patch({ query: next });
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.currentTarget.blur();
            }}
          />
        </label>
        <button
          type="button"
          aria-label={t(props.locale, 'app.desktopTranscription.segmentFilters')}
          className="desktop-tx-segment__funnel"
          aria-expanded={menu === 'filters'}
          aria-controls={listId}
          data-active={filterCount > 0 || menu === 'filters' ? 'true' : 'false'}
          onClick={() => setMenu((current) => (current === 'filters' ? null : 'filters'))}
        >
          <JieyuIcon name="Funnel" />
          {filterCount > 0 ? <span>{filterCount}</span> : null}
        </button>
      </div>
      <button
        type="button"
        className="desktop-tx-segment__layers"
        aria-expanded={menu === 'layers'}
        onClick={() => setMenu((current) => (current === 'layers' ? null : 'layers'))}
      >
        {layerLabel}
        <JieyuIcon name="ChevronDown" />
      </button>
      {menu === 'layers' ? (
        <div
          className="desktop-popover desktop-tx-segment__menu"
          data-kind="layers"
          popover="manual"
          role="group"
          aria-label={layerLabel}
        >
          <label className="panel-radio">
            <input
              type="radio"
              name={`${listId}-layer`}
              checked={props.criteria.layers === null}
              onChange={() => chooseLayer(null)}
            />
            {t(props.locale, 'app.desktopTranscription.segmentAllLayers')}
          </label>
          <p className="desktop-tx-segment__menu-heading">
            {t(props.locale, 'app.desktopTranscription.segmentDependentLayers')}
          </p>
          {layers
            .filter((layer) => layer.id === mainId || layer.hostLayerId !== null)
            .map((layer) => (
              <label className="panel-checkbox" key={layer.id}>
                <input
                  type="checkbox"
                  checked={props.criteria.layers?.includes(layer.id) ?? false}
                  onChange={() => chooseLayer(layer.id)}
                />
                <span>{layer.name}</span>
                {layer.id === mainId ? (
                  <small>{t(props.locale, 'app.desktopTranscription.segmentMainLayer')}</small>
                ) : null}
              </label>
            ))}
          {independent.size > 0 ? (
            <p className="desktop-tx-segment__menu-heading">
              {t(props.locale, 'app.desktopTranscription.segmentIndependentLayers')}
            </p>
          ) : null}
          {[...independent].map((id) => (
            <label className="panel-radio" key={id}>
              <input
                type="radio"
                name={`${listId}-layer`}
                checked={selectedIndependent === id}
                onChange={() => chooseLayer(id)}
              />
              {layers.find((layer) => layer.id === id)?.name}
            </label>
          ))}
          <p className="desktop-tx-segment__menu-hint">
            {t(props.locale, 'app.desktopTranscription.segmentLayerHint')}
          </p>
        </div>
      ) : null}
      {filterCount > 0 ? (
        <div className="desktop-tx-segment__chips">
          {(props.criteria.speakers ?? []).map((id) => (
            <button
              key={String(id)}
              type="button"
              onClick={() => patch({ speakers: toggleMember(props.criteria.speakers, id) })}
            >
              {featureFlags.desktopInterlocutorsEnabled &&
                t(props.locale, 'app.interlocutorFilter.speaker') + ' '}
              {personLabel(props.locale, props.speakers, id, false)}
              <JieyuIcon name="X" />
            </button>
          ))}
          {(recipients ?? []).map((id) => (
            <PanelButton
              size="compact"
              key={'recipient-' + String(id)}
              type="button"
              onClick={() => patch({ recipients: toggleMember(recipients, id) })}
            >
              {t(props.locale, 'app.interlocutorFilter.recipient')}{' '}
              {personLabel(props.locale, props.speakers, id, true)}
              <JieyuIcon name="X" />
            </PanelButton>
          ))}
          {(props.criteria.certainty ?? []).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => patch({ certainty: toggleMember(props.criteria.certainty, id) })}
            >
              {certaintyLabel(props.locale, id)}
              <JieyuIcon name="X" />
            </button>
          ))}
          {(props.criteria.notes ?? []).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => patch({ notes: toggleMember(props.criteria.notes, id) })}
            >
              {t(
                props.locale,
                id === 'present'
                  ? 'app.desktopTranscription.segmentNotesPresent'
                  : 'app.desktopTranscription.segmentNotesAbsent',
              )}
              <JieyuIcon name="X" />
            </button>
          ))}
        </div>
      ) : null}
      {menu === 'filters' ? (
        <FilterMenu
          id={listId}
          locale={props.locale}
          criteria={props.criteria}
          speakers={props.speakers}
          {...(props.speakerCounts === undefined ? {} : { speakerCounts: props.speakerCounts })}
          {...(props.recipientCounts === undefined
            ? {}
            : { recipientCounts: props.recipientCounts })}
          onToggleRecipient={(id) => patch({ recipients: toggleMember(recipients, id) })}
          hitCount={props.result?.hitCount ?? null}
          onToggleSpeaker={(id) => patch({ speakers: toggleMember(props.criteria.speakers, id) })}
          onToggleCertainty={(id) =>
            patch({ certainty: toggleMember(props.criteria.certainty, id) })
          }
          onToggleNote={(id) => patch({ notes: toggleMember(props.criteria.notes, id) })}
          onClearNotes={() => patch({ notes: null })}
          onClear={props.onClear}
        />
      ) : null}
      {notesBlocked ? (
        <p className="desktop-tx-context__empty">
          {props.notesStatus === 'error'
            ? t(props.locale, 'app.desktopTranscription.segmentNotesError')
            : t(props.locale, 'app.desktopTranscription.segmentNotesLoading')}
          {props.notesStatus === 'error' ? (
            <PanelButton
              variant="subtle"
              size="compact"
              icon="RotateCcw"
              onClick={props.onRetryNotes}
            >
              {t(props.locale, 'app.desktopTranscription.segmentNotesRetry')}
            </PanelButton>
          ) : null}
        </p>
      ) : props.result?.showRatio && shownSegmentCount(props.result) === 0 ? (
        <p className="desktop-tx-context__empty">
          {t(props.locale, 'app.desktopTranscription.segmentEmpty')}
          <PanelButton variant="subtle" size="compact" onClick={props.onClear}>
            {t(props.locale, 'app.desktopTranscription.segmentClear')}
          </PanelButton>
        </p>
      ) : null}
    </div>
  );
}

function certaintyLabel(locale: Locale, id: SegmentCertainty): string {
  if (id === 'certain') return t(locale, 'transcription.unit.selfCertainty.certain');
  if (id === 'uncertain') return t(locale, 'transcription.unit.selfCertainty.uncertain');
  if (id === 'not_understood') return t(locale, 'transcription.unit.selfCertainty.notUnderstood');
  return t(locale, 'workspace.annotation.selfCertaintyNone');
}

function FilterMenu(props: {
  id: string;
  locale: Locale;
  criteria: SegmentFilterCriteria;
  speakers: readonly { id: string; name: string; code?: string }[];
  recipientCounts?: ReadonlyMap<string | null, number>;
  speakerCounts?: ReadonlyMap<string | null, number>;
  hitCount: number | null;
  onToggleRecipient: (id: string | null) => void;
  onToggleSpeaker: (id: string | null) => void;
  onToggleCertainty: (id: SegmentCertainty) => void;
  onToggleNote: (id: SegmentNoteChoice) => void;
  onClearNotes: () => void;
  onClear: () => void;
}) {
  return (
    <div
      className="desktop-popover desktop-tx-segment__menu"
      popover="manual"
      id={props.id}
      role="group"
      aria-label={t(props.locale, 'app.desktopTranscription.segmentFilters')}
    >
      <SegmentPeopleChoices
        locale={props.locale}
        people={props.speakers}
        recipient={false}
        checked={props.criteria.speakers}
        counts={props.speakerCounts}
        toggle={props.onToggleSpeaker}
      />
      {featureFlags.desktopInterlocutorsEnabled && (
        <SegmentPeopleChoices
          locale={props.locale}
          people={props.speakers}
          recipient
          checked={props.criteria.recipients ?? null}
          counts={props.recipientCounts}
          toggle={props.onToggleRecipient}
        />
      )}
      <p>{t(props.locale, 'app.desktopTranscription.segmentCertainty')}</p>
      {CERTAINTY.map((id) => (
        <label className="panel-checkbox" key={id}>
          <input
            type="checkbox"
            checked={props.criteria.certainty?.includes(id) ?? false}
            onChange={() => props.onToggleCertainty(id)}
          />
          {certaintyLabel(props.locale, id)}
        </label>
      ))}
      <p>{t(props.locale, 'app.desktopTranscription.segmentNotes')}</p>
      <div className="desktop-tx-segment__notes">
        <PanelButton
          size="compact"
          variant="choice"
          type="button"
          aria-pressed={props.criteria.notes === null}
          onClick={props.onClearNotes}
        >
          {t(props.locale, 'app.desktopTranscription.segmentNotesAny')}
        </PanelButton>
        {(['present', 'absent'] as const).map((id) => (
          <PanelButton
            size="compact"
            variant="choice"
            key={id}
            type="button"
            aria-pressed={props.criteria.notes?.includes(id) ?? false}
            onClick={() => props.onToggleNote(id)}
          >
            {t(
              props.locale,
              id === 'present'
                ? 'app.desktopTranscription.segmentNotesPresent'
                : 'app.desktopTranscription.segmentNotesAbsent',
            )}
          </PanelButton>
        ))}
      </div>
      <div className="desktop-tx-segment__footer">
        <PanelButton size="compact" onClick={props.onClear}>
          {t(props.locale, 'app.desktopTranscription.segmentClear')}
        </PanelButton>
        {props.hitCount === null ? null : (
          <span>
            {tf(props.locale, 'app.desktopTranscription.segmentMatchCount', {
              count: props.hitCount,
            })}
          </span>
        )}
      </div>
    </div>
  );
}

export function SegmentFilterStatus(
  props: Pick<SegmentFilterPanelProps, 'locale' | 'result' | 'onRefresh' | 'onClear'>,
) {
  return (
    <>
      {props.result?.showRatio ? (
        <span className="desktop-tx-segment__ratio">
          <span>{props.result.hitCount}</span>
          <span>/{props.result.totalCount}</span>
          {('staleCount' in props.result
            ? props.result.staleCount
            : props.result.staleUnitIds.length) > 0 ? (
            <button
              type="button"
              aria-label={t(props.locale, 'app.desktopTranscription.segmentRefresh')}
              onClick={props.onRefresh}
            >
              <JieyuIcon name="RefreshCw" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label={t(props.locale, 'app.desktopTranscription.segmentClear')}
            onClick={props.onClear}
          >
            <JieyuIcon name="X" />
          </button>
        </span>
      ) : null}
    </>
  );
}
