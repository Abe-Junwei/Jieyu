import { clearExit, dismissVisual } from '../hooks/ui/motionExit';
import { IconTipTrigger } from '../components/ui/IconTip';
import { MenuFlyout, SideList } from './DesktopTranscriptionMenuFlyout';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t, tf, type Locale } from '../i18n';
import { useLocalFonts } from '../hooks/fonts/useLocalFonts';
import {
  fontPresetChoices,
  layerStyleMenuContext,
  localFontMatchNames,
  systemDefaultFontKey,
} from '../utils/layerDisplayStyle';
import {
  nextLayerName,
  type LayerCommandId,
  type LayerCommandItem,
} from './desktopTranscriptionLayerCommands';

export interface LayerStyleFields {
  languageId: string | null;
  orthographyApplicable?: boolean;
  orthographyId: string | null;
  orthographyName: string;
  scriptTag: string | null;
  displayFont: string | null;
  displayFontSize: number | null;
  displayBold: boolean;
  displayItalic: boolean;
}

export interface LayerStyleChange {
  orthographyId: string | null;
  displayFont: string | null;
  displayFontSize: number | null;
  displayBold: boolean;
  displayItalic: boolean;
  reset?: boolean;
}

export function layerStyleFields(
  layer:
    | {
        languageId?: string | null;
        contentType?: string;
        modality?: string;
        orthographyId?: string | null;
        orthographyName?: Record<string, string> | null;
        orthographyScriptTag?: string | null;
        displayFont?: string | null;
        displayFontSize?: number | null;
        displayBold?: boolean;
        displayItalic?: boolean;
      }
    | undefined,
  locale: string,
): LayerStyleFields | undefined {
  if (layer === undefined || layer.modality === 'audio') return undefined;
  return {
    languageId: layer.languageId ?? null,
    orthographyApplicable: layer.contentType !== 'point',
    orthographyId: layer.orthographyId ?? null,
    orthographyName: labelOf(layer.orthographyName ?? undefined, locale),
    scriptTag: layer.orthographyScriptTag ?? null,
    displayFont: layer.displayFont ?? null,
    displayFontSize: layer.displayFontSize ?? null,
    displayBold: layer.displayBold === true,
    displayItalic: layer.displayItalic === true,
  };
}

export function styleMenuProps(
  fields: LayerStyleFields | undefined,
  loadOrthographies: (
    languageId: string,
  ) => Promise<{ id: string; name: Record<string, string>; scriptTag: string }[]>,
  onApplyStyle: (change: LayerStyleChange) => void,
):
  | {
      styleFields: LayerStyleFields;
      loadOrthographies: typeof loadOrthographies;
      onApplyStyle: typeof onApplyStyle;
    }
  | Record<string, never> {
  if (fields === undefined) return {};
  return { styleFields: fields, loadOrthographies, onApplyStyle };
}

export function readOrthographyRows(
  result: unknown,
): { id: string; name: Record<string, string>; scriptTag: string }[] {
  if (!Array.isArray(result)) return [];
  return result.flatMap((row) => {
    if (typeof row !== 'object' || row === null) return [];
    const item = row as { id?: unknown; name?: unknown; scriptTag?: unknown };
    if (typeof item.id !== 'string' || typeof item.scriptTag !== 'string') return [];
    if (typeof item.name !== 'object' || item.name === null) return [];
    const name: Record<string, string> = {};
    for (const [key, value] of Object.entries(item.name)) {
      if (typeof value === 'string') name[key] = value;
    }
    return [{ id: item.id, name, scriptTag: item.scriptTag }];
  });
}

export function labelOf(name: Record<string, string> | undefined, locale: string): string {
  if (name === undefined) return '';
  const preferred = locale.startsWith('zh') ? name.zh : name.en;
  return (preferred ?? name.zh ?? name.en ?? Object.values(name)[0] ?? '').trim();
}

type OrthographyOption = { id: string; name: string; scriptTag: string };

function useOrthographyOptions(
  languageId: string | null,
  locale: Locale,
  load:
    | ((
        languageId: string,
      ) => Promise<{ id: string; name: Record<string, string>; scriptTag: string }[]>)
    | undefined,
): OrthographyOption[] {
  const [options, setOptions] = useState<OrthographyOption[]>([]);
  useEffect(() => {
    if (languageId === null || load === undefined) {
      setOptions([]);
      return undefined;
    }
    let live = true;
    void load(languageId).then((rows) => {
      if (!live) return;
      setOptions(
        rows.map((row) => ({
          id: row.id,
          name: labelOf(row.name, locale),
          scriptTag: row.scriptTag,
        })),
      );
    });
    return () => {
      live = false;
    };
  }, [languageId, locale, load]);
  return options;
}

const LANE_MODES = [
  ['single', 'app.desktopTranscription.laneSingle'],
  ['auto', 'app.desktopTranscription.laneAuto'],
  ['one-per-speaker', 'app.desktopTranscription.laneFixed'],
] as const;

function LayerCommandMenu(props: {
  label: string;
  items: readonly LayerCommandItem[];
  open: boolean;
  onToggle: () => void;
  onRun: (command: LayerCommandId) => void;
}) {
  return (
    <MenuFlyout label={props.label} open={props.open} onToggle={props.onToggle}>
      {props.items.map((item) => (
        <Fragment key={item.id}>
          {item.ruleBefore ? <div className="desktop-tx-menu__rule" role="separator" /> : null}
          <IconTipTrigger label={item.disabledReason ?? ''} suspended={!item.disabledReason}>
            <button
              type="button"
              role="menuitem"
              aria-label={item.label}
              className={item.danger === true ? 'is-danger' : undefined}
              aria-disabled={item.disabledReason === undefined ? undefined : true}
              aria-description={item.disabledReason}
              onClick={() => {
                if (item.disabledReason !== undefined) return;
                props.onRun(item.id);
              }}
            >
              {item.label}
            </button>
          </IconTipTrigger>
        </Fragment>
      ))}
    </MenuFlyout>
  );
}

export interface LayerCreateActions {
  layers: readonly {
    id: string;
    name: Record<string, string>;
    contentType?: string;
    tierType?: string;
    modality?: string;
  }[];
  links?: readonly { layerId: string; hostLayerId: string; isPreferred?: boolean }[];
  hostId?: string | null;
  scopeKey?: string;
  hostName?: string;
  canCreatePoint?: boolean;
  onCreate: (
    kind: 'transcription' | 'translation' | 'orthography' | 'point',
    label: string,
    sourceLayerId?: string,
  ) => void;
  onCreatePair: (
    kind: 'voice' | 'oral',
    audioName: string,
    textName: string,
    sourceLayerId?: string,
  ) => void;
}

function LayerCreateMenu(props: {
  locale: Locale;
  open: boolean;
  onToggle: () => void;
  create: LayerCreateActions;
}) {
  const missingHost = props.create.hostId === null;
  const hostReason = missingHost
    ? t(props.locale, 'app.desktopTranscription.menuHostMissing')
    : undefined;
  const pairReason = (kind: 'voice' | 'oral') =>
    hostReason ??
    (props.create.layers.some(
      (layer) =>
        layer.modality === 'audio' &&
        layer.contentType === (kind === 'voice' ? 'transcription' : 'translation') &&
        props.create.links?.some(
          (link) =>
            link.layerId === layer.id &&
            link.hostLayerId === props.create.hostId &&
            link.isPreferred,
        ),
    )
      ? t(props.locale, 'app.desktopTranscription.recordingPairExists')
      : undefined);
  const hostedLabel = (label: string) =>
    props.create.hostName
      ? tf(props.locale, 'app.desktopTranscription.menuForHost', {
          action: label,
          name: props.create.hostName,
        })
      : label;
  const name = (key: Parameters<typeof t>[1]) =>
    nextLayerName(t(props.locale, key), props.create.layers, props.locale);
  return (
    <MenuFlyout
      label={t(props.locale, 'app.desktopTranscription.layerCreateMenu')}
      open={props.open}
      onToggle={props.onToggle}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() =>
          props.create.onCreate(
            'transcription',
            name('app.desktopTranscription.contextLayerTranscription'),
          )
        }
      >
        {t(props.locale, 'transcription.laneHeader.layer.createTranscription')}
      </button>
      <IconTipTrigger label={hostReason ?? ''} suspended={!hostReason}>
        <button
          type="button"
          role="menuitem"
          aria-disabled={missingHost || undefined}
          aria-description={hostReason}
          onClick={() =>
            !missingHost &&
            props.create.onCreate('orthography', name('app.desktopTranscription.orthographyName'))
          }
        >
          {hostedLabel(t(props.locale, 'app.desktopTranscription.orthographyAdd'))}
        </button>
      </IconTipTrigger>
      <IconTipTrigger label={hostReason ?? ''} suspended={!hostReason}>
        <button
          type="button"
          role="menuitem"
          aria-disabled={missingHost || undefined}
          aria-description={hostReason}
          onClick={() =>
            !missingHost &&
            props.create.onCreate(
              'translation',
              name('app.desktopTranscription.contextLayerTranslation'),
            )
          }
        >
          {hostedLabel(t(props.locale, 'transcription.laneHeader.layer.createTranslation'))}
        </button>
      </IconTipTrigger>
      <IconTipTrigger label={pairReason('voice') ?? ''} suspended={!pairReason('voice')}>
        <button
          type="button"
          role="menuitem"
          aria-disabled={!!pairReason('voice') || undefined}
          aria-description={pairReason('voice')}
          onClick={() =>
            !pairReason('voice') &&
            props.create.onCreatePair(
              'voice',
              name('app.desktopTranscription.contextLayerVoice'),
              name('app.desktopTranscription.contextLayerVoiceText'),
            )
          }
        >
          {hostedLabel(t(props.locale, 'transcription.laneHeader.layer.createVoice'))}
        </button>
      </IconTipTrigger>
      <IconTipTrigger label={pairReason('oral') ?? ''} suspended={!pairReason('oral')}>
        <button
          type="button"
          role="menuitem"
          aria-disabled={!!pairReason('oral') || undefined}
          aria-description={pairReason('oral')}
          onClick={() =>
            !pairReason('oral') &&
            props.create.onCreatePair(
              'oral',
              name('app.desktopTranscription.contextLayerOral'),
              name('app.desktopTranscription.contextLayerOralText'),
            )
          }
        >
          {hostedLabel(t(props.locale, 'transcription.laneHeader.layer.createOral'))}
        </button>
      </IconTipTrigger>
      <IconTipTrigger
        label={
          (props.create.canCreatePoint === false
            ? t(props.locale, 'app.desktopTranscription.pointNeedsMedia')
            : undefined) ?? ''
        }
        suspended={
          !(props.create.canCreatePoint === false
            ? t(props.locale, 'app.desktopTranscription.pointNeedsMedia')
            : undefined)
        }
      >
        <button
          type="button"
          role="menuitem"
          aria-disabled={props.create.canCreatePoint === false ? true : undefined}
          aria-description={
            props.create.canCreatePoint === false
              ? t(props.locale, 'app.desktopTranscription.pointNeedsMedia')
              : undefined
          }
          onClick={() => {
            if (props.create.canCreatePoint === false) return;
            props.create.onCreate('point', name('app.desktopTranscription.contextLayerPoint'));
          }}
        >
          {t(props.locale, 'transcription.laneHeader.layer.createPoint')}
        </button>
      </IconTipTrigger>
    </MenuFlyout>
  );
}

/** Right-click menu on a timeline layer header. Style fields sit under the collapse action. */
export function DesktopLayerHeaderMenu(props: {
  locale: Locale;
  x: number;
  y: number;
  onCollapse?: () => void;
  collapsed?: boolean;
  lane?: {
    mode: 'single' | 'auto' | 'one-per-speaker';
    conflicts: boolean;
    lockable?: boolean;
    onMode: (mode: 'single' | 'auto' | 'one-per-speaker') => void;
    onLock: () => void;
    onClearConflicts: () => void;
  };
  commands?: readonly LayerCommandItem[];
  onCommand?: (command: LayerCommandId) => void;
  create?: LayerCreateActions;
  fields?: LayerStyleFields;
  loadOrthographies?: (
    languageId: string,
  ) => Promise<{ id: string; name: Record<string, string>; scriptTag: string }[]>;
  onApply?: (change: LayerStyleChange) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    clearExit('menu');
    const menu = panelRef.current;
    return menu ? () => dismissVisual(menu, 'menu') : undefined;
  }, []);
  useEffect(() => {
    const previous = document.activeElement;
    const panel = panelRef.current;
    panel?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        (document.activeElement === document.body || panel?.contains(document.activeElement))
      )
        previous.focus();
    };
  }, []);
  const [place, setPlace] = useState({ x: props.x, y: props.y });
  const [flyout, setFlyout] = useState<
    'layer' | 'create' | 'lane' | 'style' | 'orthography' | null
  >(null);
  const toggleFlyout = (id: 'layer' | 'create' | 'lane' | 'style' | 'orthography') =>
    setFlyout((current) => (current === id ? null : id));
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (panel === null) return;
    const box = panel.getBoundingClientRect();
    setPlace({
      x: Math.max(8, Math.min(props.x, window.innerWidth - box.width - 8)),
      y: Math.max(8, Math.min(props.y, window.innerHeight - box.height - 8)),
    });
  }, [props.x, props.y]);
  const style =
    props.fields === undefined || props.onApply === undefined
      ? null
      : {
          fields: props.fields,
          onApply: props.onApply,
          loadOrthographies: props.loadOrthographies,
        };
  const orthographies = useOrthographyOptions(
    style?.fields.languageId ?? null,
    props.locale,
    style?.loadOrthographies,
  );
  const deleteCommand = props.commands?.find((item) => item.id === 'delete');
  const layerCommands = props.commands?.filter((item) => item.id !== 'delete') ?? [];
  const lockReason =
    props.lane?.mode === 'single'
      ? t(props.locale, 'app.desktopTranscription.laneLockSingle')
      : props.lane?.lockable === false
        ? t(props.locale, 'app.desktopTranscription.laneLockNeedsSpeaker')
        : undefined;
  const picked = orthographies.find((item) => item.id === style?.fields.orthographyId);
  const styleFields =
    style === null
      ? null
      : { ...style.fields, scriptTag: picked?.scriptTag ?? style.fields.scriptTag };
  const applyStyle = (change: Partial<LayerStyleChange>) => {
    if (style === null) return;
    style.onApply({
      orthographyId: style.fields.orthographyId,
      displayFont: style.fields.displayFont,
      displayFontSize: style.fields.displayFontSize,
      displayBold: style.fields.displayBold,
      displayItalic: style.fields.displayItalic,
      ...change,
    });
  };
  return createPortal(
    <div
      ref={panelRef}
      className="desktop-action-menu desktop-tx-menu desktop-tx-layer-menu"
      role="dialog"
      aria-label={t(props.locale, 'app.desktopTranscription.layerStyle')}
      style={{ left: place.x, top: place.y }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (
          (event.target as HTMLElement).matches('input, textarea, select') &&
          event.key !== 'Escape'
        )
          return;
        const active = document.activeElement as HTMLElement;
        const panel = active?.closest('[role="menu"]') ?? panelRef.current;
        const buttons = [...(panel?.querySelectorAll<HTMLButtonElement>('button') ?? [])].filter(
          (button) =>
            !button.disabled &&
            button.closest('[role="menu"]') ===
              (panel?.getAttribute('role') === 'menu' ? panel : null),
        );
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          const index = buttons.indexOf(active as HTMLButtonElement);
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? buttons.length - 1
                : (index + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
          buttons[next]?.focus();
        } else if (event.key === 'ArrowRight' && active?.hasAttribute('aria-haspopup')) {
          event.preventDefault();
          event.stopPropagation();
          if (active.getAttribute('aria-expanded') !== 'true') active.click();
          requestAnimationFrame(() =>
            active.parentElement
              ?.querySelector<HTMLElement>(
                '.desktop-tx-layer-menu__flyout input, .desktop-tx-layer-menu__flyout button',
              )
              ?.focus(),
          );
        } else if ((event.key === 'Escape' || event.key === 'ArrowLeft') && flyout !== null) {
          event.preventDefault();
          event.stopPropagation();
          const trigger = active
            .closest('.desktop-tx-layer-menu__sub')
            ?.querySelector<HTMLButtonElement>(':scope > button');
          setFlyout(null);
          trigger?.focus();
        }
      }}
    >
      {props.onCollapse && (
        <button type="button" role="menuitem" onClick={props.onCollapse}>
          {t(
            props.locale,
            props.collapsed
              ? 'app.desktopTranscription.layerExpand'
              : 'app.desktopTranscription.layerCollapse',
          )}
        </button>
      )}
      {props.onCommand === undefined || layerCommands.length === 0 ? null : (
        <LayerCommandMenu
          label={t(props.locale, 'app.desktopTranscription.layerMenu')}
          items={layerCommands}
          open={flyout === 'layer'}
          onToggle={() => toggleFlyout('layer')}
          onRun={props.onCommand}
        />
      )}
      {props.create === undefined ? null : (
        <LayerCreateMenu
          locale={props.locale}
          open={flyout === 'create'}
          onToggle={() => toggleFlyout('create')}
          create={props.create}
        />
      )}
      {props.lane === undefined ? null : (
        <MenuFlyout
          label={t(props.locale, 'app.desktopTranscription.laneMenu')}
          open={flyout === 'lane'}
          onToggle={() => toggleFlyout('lane')}
          value={t(
            props.locale,
            LANE_MODES.find(([mode]) => mode === props.lane?.mode)?.[1] ??
              'app.desktopTranscription.laneSingle',
          )}
        >
          {LANE_MODES.map(([mode, key]) => (
            <button
              key={mode}
              type="button"
              role="menuitemradio"
              aria-checked={props.lane?.mode === mode}
              onClick={() => props.lane?.onMode(mode)}
            >
              {t(props.locale, key)}
            </button>
          ))}
          <IconTipTrigger label={lockReason ?? ''} suspended={!lockReason}>
            <button
              type="button"
              role="menuitem"
              aria-label={t(props.locale, 'app.desktopTranscription.laneLock')}
              aria-disabled={!!lockReason || undefined}
              aria-description={lockReason}
              onClick={() => {
                if (lockReason) return;
                props.lane?.onLock();
              }}
            >
              {t(props.locale, 'app.desktopTranscription.laneLock')}
            </button>
          </IconTipTrigger>
          {props.lane.conflicts ? (
            <button type="button" role="menuitem" onClick={props.lane.onClearConflicts}>
              {t(props.locale, 'app.desktopTranscription.laneUnlockConflicts')}
            </button>
          ) : null}
        </MenuFlyout>
      )}
      {style === null ||
      styleFields === null ||
      style.loadOrthographies === undefined ||
      style.fields.orthographyApplicable === false ? null : (
        <SideList
          label={t(props.locale, 'app.desktopTranscription.layerStyleOrthography')}
          valueLabel={
            picked?.name ||
            style.fields.orthographyName ||
            t(props.locale, 'app.desktopTranscription.layerStyleNone')
          }
          open={flyout === 'orthography'}
          disabled={style.fields.languageId === null}
          disabledReason={
            style.fields.languageId === null
              ? t(props.locale, 'app.desktopTranscription.menuLanguageMissing')
              : undefined
          }
          options={[
            {
              id: '',
              label: t(props.locale, 'app.desktopTranscription.layerStyleNone'),
              selected: style.fields.orthographyId === null,
            },
            ...orthographies.map((item) => ({
              id: item.id,
              label: item.name,
              selected: item.id === style.fields.orthographyId,
            })),
          ]}
          onToggle={() => toggleFlyout('orthography')}
          onPick={(id) => applyStyle({ orthographyId: id === '' ? null : id })}
        />
      )}
      {style === null || styleFields === null ? null : (
        <MenuFlyout
          label={t(props.locale, 'app.desktopTranscription.styleMenu')}
          panel
          open={flyout === 'style'}
          onToggle={() => toggleFlyout('style')}
        >
          <StyleFields locale={props.locale} fields={styleFields} onApply={style.onApply} />
        </MenuFlyout>
      )}
      {deleteCommand === undefined || props.onCommand === undefined ? null : (
        <>
          <div className="desktop-tx-menu__rule" role="separator" />
          <IconTipTrigger
            label={deleteCommand.disabledReason ?? ''}
            suspended={!deleteCommand.disabledReason}
          >
            <button
              type="button"
              role="menuitem"
              className="is-danger"
              aria-label={deleteCommand.label}
              aria-disabled={!!deleteCommand.disabledReason || undefined}
              aria-description={deleteCommand.disabledReason}
              onClick={() => {
                if (!deleteCommand.disabledReason) props.onCommand?.('delete');
              }}
            >
              {deleteCommand.label}
            </button>
          </IconTipTrigger>
        </>
      )}
    </div>,
    document.body,
  );
}

function StyleFields(props: {
  locale: Locale;
  fields: LayerStyleFields;
  onApply: (change: LayerStyleChange) => void;
}) {
  const { fields, locale } = props;
  const localFonts = useLocalFonts();
  const menu = layerStyleMenuContext({
    languageId: fields.languageId,
    scriptTag: fields.scriptTag,
  });
  const presets = fontPresetChoices(menu.scriptTag);
  const defaultFont =
    presets.find((preset) => preset.key === systemDefaultFontKey)?.key ?? systemDefaultFontKey;

  const [open, setOpen] = useState<'font' | null>(null);
  const apply = (change: Partial<LayerStyleChange>) => {
    setOpen(null);
    props.onApply({
      orthographyId: fields.orthographyId,
      displayFont: fields.displayFont,
      displayFontSize: fields.displayFontSize,
      displayBold: fields.displayBold,
      displayItalic: fields.displayItalic,
      ...change,
    });
  };
  const fontChoices = presets
    .filter((preset) => preset.key !== systemDefaultFontKey)
    .filter((preset, index, list) => list.findIndex((item) => item.key === preset.key) === index);
  const fontLabel =
    fields.displayFont === null
      ? defaultFont
      : (fontChoices.find((preset) => preset.key === fields.displayFont)?.key ??
        fields.displayFont);

  return (
    <>
      <SideList
        label={t(locale, 'app.desktopTranscription.layerStyleFont')}
        valueLabel={fontLabel}
        open={open === 'font'}
        search={{
          label: t(locale, 'msg.layerStyle.findFonts'),
          placeholder: t(locale, 'msg.layerStyle.searchAllLocalFonts'),
          emptyLabel: t(locale, 'msg.layerStyle.noMatchingLocalFonts'),
        }}
        options={[
          { id: '', label: defaultFont, selected: fields.displayFont === null },
          ...fontChoices.map((preset) => ({
            id: preset.key,
            label: preset.key,
            selected: preset.key === fields.displayFont,
          })),
          ...(localFonts.status === 'loaded'
            ? localFonts.fonts.map((font) => ({
                id: font.family,
                label: font.family,
                selected: font.family === fields.displayFont,
                extra: localFontMatchNames(font),
              }))
            : []),
          ...(fields.displayFont !== null &&
          !fontChoices.some((preset) => preset.key === fields.displayFont) &&
          !localFonts.fonts.some((font) => font.family === fields.displayFont)
            ? [{ id: fields.displayFont, label: fields.displayFont, selected: true }]
            : []),
        ]}
        onToggle={() =>
          setOpen((current) => {
            if (current === 'font') return null;
            void localFonts.loadLocalFonts();
            return 'font';
          })
        }
        onPick={(id) => apply({ displayFont: id === '' ? null : id })}
      />
      <label className="desktop-tx-layer-menu__row">
        <span>{t(locale, 'app.desktopTranscription.layerStyleSize')}</span>
        <input
          aria-label={t(locale, 'app.desktopTranscription.layerStyleSize')}
          type="number"
          min={8}
          max={36}
          step={1}
          value={fields.displayFontSize ?? 13}
          onChange={(event) => {
            const size = Number(event.target.value);
            if (Number.isInteger(size) && size >= 8 && size <= 36) apply({ displayFontSize: size });
          }}
        />
      </label>
      <label className="desktop-tx-layer-menu__choice">
        <span>{t(locale, 'app.desktopTranscription.layerStyleBold')}</span>
        <input
          type="radio"
          checked={fields.displayBold}
          onChange={() => apply({ displayBold: true })}
          onClick={(event) => {
            if (!fields.displayBold) return;
            event.preventDefault();
            apply({ displayBold: false });
          }}
        />
      </label>
      <label className="desktop-tx-layer-menu__choice">
        <span>{t(locale, 'app.desktopTranscription.layerStyleItalic')}</span>
        <input
          type="radio"
          checked={fields.displayItalic}
          onChange={() => apply({ displayItalic: true })}
          onClick={(event) => {
            if (!fields.displayItalic) return;
            event.preventDefault();
            apply({ displayItalic: false });
          }}
        />
      </label>
      <div className="desktop-tx-menu__rule" />
      <button
        type="button"
        onClick={() =>
          props.onApply({
            orthographyId: null,
            displayFont: null,
            displayFontSize: null,
            displayBold: false,
            displayItalic: false,
            reset: true,
          })
        }
      >
        {t(locale, 'app.desktopTranscription.layerStyleReset')}
      </button>
    </>
  );
}
