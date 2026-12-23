import type { UnitSelfCertainty } from '../utils/unitSelfCertainty';
import { useDesktopTextLanguages } from './useDesktopTextLanguages';
import type {
  TranscriptionMetadata,
  TranscriptionMetadataInput as Input,
} from './desktopTranscriptionMetadataTypes';
export type { TranscriptionMetadata } from './desktopTranscriptionMetadataTypes';
import { setScopedUnitCertainty } from './desktopTranscriptionCertainty';
import { useDesktopUnitRecord } from './useDesktopUnitRecord';
import { isTextMenuLayer } from './desktopTranscriptionMenuContext';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import { useQuery } from '@tanstack/react-query';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { createDesktopClient, type ContentNote } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import { t } from '../i18n';
import type { ContextMenuItem } from '../components/ContextMenu';
import { SelfCertaintyIcon } from '../components/SelfCertaintyIcon';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';
import { DesktopTranscriptionNotesDialog } from './DesktopTranscriptionNotesDialog';

type Request = ComponentProps<typeof DesktopTranscriptionNotesDialog>['request'] & {
  sessionId: string | null;
  manuscriptId: string | null;
  operationId: string;
};
const CERTAINTY = [
  ['not_understood', 'transcription.unit.selfCertainty.notUnderstood'],
  ['uncertain', 'transcription.unit.selfCertainty.uncertain'],
  ['certain', 'transcription.unit.selfCertainty.certain'],
] as const;

export function useDesktopTranscriptionMetadataController(input: Input) {
  const byLayer = useMemo(() => {
    const entries = input.layers.map((layer) => {
      const units = new Map(layer.units.map((unit) => [unit.id, unit]));
      return [layer.id, { layer, units }] as const;
    });
    return new Map(entries);
  }, [input.layers]);
  const live = useRef(input);
  live.current = input;
  const [request, setRequest] = useState<Request | null>(null);
  const record = useDesktopUnitRecord(input);
  const languages = useDesktopTextLanguages({
    ...input,
    hasRanges: input.layers.some((l) => l.units.some((u) => u.languageRanges?.length)),
  });
  const toast = useToast();
  const { sessionId, manuscriptId, desktopCall, enabled } = input;
  useEffect(() => {
    setRequest(null);
  }, [sessionId, manuscriptId]);
  const queried = useQuery({
    queryKey: [...desktopQueryKeys.unitNotes(sessionId ?? '', manuscriptId), 'transcription'],
    enabled: enabled && sessionId !== null && manuscriptId !== null && desktopCall !== undefined,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      (await desktopCall!(sessionId!, 'notes.list', { manuscriptId })) as ContentNote[],
  });
  const notes = queried.data ?? [];
  function targets(unitId: string, textLayerId?: string) {
    const now = live.current;
    const layer =
      textLayerId === undefined
        ? now.layers.find((row) => row.units.some((unit) => unit.id === unitId))
        : now.layers.find((row) => row.id === textLayerId);
    return {
      ids: segmentMenuTargets(
        unitId,
        now.selectedUnitIds,
        layer?.units.map((unit) => unit.id) ?? [],
      ),
      layer,
    };
  }
  const beforeMetadata = (ids: readonly string[], go: () => void) =>
    live.current.beforeMetadata ? live.current.beforeMetadata(ids, go) : go();
  function open(
    unitId: string,
    textLayerId?: string,
    single = false,
    frozenIds?: readonly string[],
  ) {
    const layer = targets(unitId, textLayerId).layer;
    const ids = single ? [unitId] : [...(frozenIds ?? targets(unitId, textLayerId).ids)];
    beforeMetadata(ids, () => {
      if (live.current.sessionId !== sessionId || live.current.manuscriptId !== manuscriptId)
        return;
      setRequest({
        sessionId,
        manuscriptId,
        index: (layer?.units.findIndex((unit) => unit.id === unitId) ?? 0) + 1,
        scopeLabel:
          textLayerId === undefined
            ? t(input.locale, 'app.desktopTranscription.notesWholeSegment')
            : layerLabel(layer?.name ?? {}, input.locale, layer?.id ?? ''),
        unitIds: ids,
        ...(textLayerId === undefined ? {} : { textLayerId }),
        operationId: crypto.randomUUID(),
      });
    });
  }
  const certainty = (ids: readonly string[], layerId: string, value: UnitSelfCertainty | null) =>
    setScopedUnitCertainty(
      () => live.current,
      sessionId,
      manuscriptId,
      toast.showToast,
      ids,
      layerId,
      value,
    );
  const scoped = (unitId: string, textLayerId?: string) =>
    notes.filter(
      (note) =>
        note.unitId === unitId &&
        note.attachment === 'active' &&
        (textLayerId === undefined
          ? note.anchorKind === 'unit'
          : note.anchorKind === 'unit_text' &&
            note.unitTextId ===
              live.current.layers
                .find((layer) => layer.id === textLayerId)
                ?.units.find((unit) => unit.id === unitId)?.textId),
    );
  const metadata: TranscriptionMetadata = {
    items: (unitId, textLayerId, frozenIds, formSelection, formMenuAnchor) => {
      const { layer, ids: resolved } = targets(unitId, textLayerId);
      const ids = [...(frozenIds ?? resolved)];
      const valid =
        ids.length > 0 && ids.every((id) => layer?.units.some((unit) => unit.id === id));
      const reason = valid ? undefined : t(input.locale, 'app.desktopTranscription.menuMixedScope');
      const bodyLayerId =
        textLayerId !== undefined && isTextMenuLayer(layer) ? textLayerId : undefined;
      if (!layer) return [];
      const values = ids.map(
        (id) => layer.units.find((unit) => unit.id === id)?.selfCertainty ?? null,
      );
      const common = values.every((value) => value === values[0]) ? values[0] : undefined;
      const note: ContextMenuItem = {
        label: t(input.locale, 'app.desktopTranscription.addNote'),
        disabled: !valid,
        disabledReason: reason,
        onClick: () => {
          if (
            valid &&
            live.current.sessionId === sessionId &&
            live.current.manuscriptId === manuscriptId
          )
            open(unitId, bodyLayerId, false, ids);
        },
        separatorBefore: true,
      };
      const recordItem =
        bodyLayerId !== undefined && ids.length === 1 && valid
          ? record.menu(
              unitId,
              bodyLayerId,
              layer.contentType === 'transcription',
              layer.units.find((unit) => unit.id === unitId),
              (openRecord) => beforeMetadata(ids, openRecord),
              formSelection,
              formMenuAnchor,
            )
          : [];
      const languageItems =
        bodyLayerId !== undefined && ids.length === 1
          ? languages.items(
              unitId,
              bodyLayerId,
              layer.units.find((u) => u.id === unitId)?.languageRanges ?? [],
              formSelection,
              formMenuAnchor,
              (go) => beforeMetadata(ids, go),
            )
          : [];
      if (!enabled) return [...recordItem, ...languageItems];
      if (bodyLayerId === undefined) return [note];
      return [
        ...recordItem,
        ...languageItems,
        note,
        {
          label: t(input.locale, 'transcription.ctxMenu.selfCertainty'),
          disabled: !valid,
          disabledReason: reason,
          children: [
            ...(common === undefined
              ? [
                  {
                    label: t(input.locale, 'app.desktopTranscription.certaintyMixed'),
                    variant: 'category' as const,
                    disabled: true,
                  },
                ]
              : []),
            ...CERTAINTY.map(([value, key]) => ({
              label: t(input.locale, key),
              separatorBefore: common === undefined && value === 'not_understood',
              icon: (
                <SelfCertaintyIcon
                  certainty={value}
                  className="timeline-annotation-self-certainty"
                  ariaLabel={t(input.locale, key)}
                />
              ),
              selectionState: common === value ? ('selected' as const) : ('unselected' as const),
              ...(common === value ? { meta: '✓' } : {}),
              onClick: () => {
                beforeMetadata(ids, () => void certainty(ids, bodyLayerId, value));
              },
            })),
            {
              label: t(input.locale, 'app.desktopTranscription.clearCertainty'),
              disabled: !values.some((value) => value !== null),
              disabledReason: values.some((value) => value !== null)
                ? undefined
                : t(input.locale, 'app.desktopTranscription.menuNothingToClear'),
              separatorBefore: true,
              onClick: () => {
                beforeMetadata(ids, () => void certainty(ids, bodyLayerId, null));
              },
            },
          ],
        },
      ];
    },
    paint: (unitId, textLayerId) => {
      const index = textLayerId === undefined ? undefined : byLayer.get(textLayerId);
      const layer = index?.layer;
      const unit = index?.units.get(unitId);
      return {
        ...(enabled && unit?.selfCertainty != null ? { selfCertainty: unit.selfCertainty } : {}),
        ...record.paint(unit, layer, beforeMetadata),
        ...languages.paint(unitId, textLayerId, unit?.languageRanges, beforeMetadata),
        noteCount: enabled ? scoped(unitId, textLayerId).length : 0,
        onNoteClick: () => open(unitId, textLayerId, true),
      };
    },
  };
  return {
    metadata,
    dialog:
      languages.dialog ??
      record.dialog ??
      (request === null || !input.sessionId || !input.desktopCall ? null : (
        <DesktopTranscriptionNotesDialog
          key={`${input.sessionId}:${request.unitIds.join(':')}:${request.textLayerId ?? ''}`}
          locale={input.locale}
          request={request}
          notes={
            request.unitIds.length === 1 ? scoped(request.unitIds[0]!, request.textLayerId) : []
          }
          onClose={() => setRequest(null)}
          onSave={async (change) => {
            const now = live.current;
            if (
              !now.sessionId ||
              !now.desktopCall ||
              now.sessionId !== request.sessionId ||
              now.manuscriptId !== request.manuscriptId
            )
              throw new Error('project is closed');
            await createDesktopClient({
              desktopCall: now.desktopCall,
            }).editUnitNotes(now.sessionId, {
              unitIds: request.unitIds,
              ...(request.textLayerId === undefined ? {} : { textLayerId: request.textLayerId }),
              operationId: request.operationId,
              ...change,
            });
            if (
              live.current.sessionId !== now.sessionId ||
              live.current.manuscriptId !== now.manuscriptId
            )
              return;
            setRequest((current) =>
              current === null || current.unitIds.length > 1
                ? null
                : { ...current, operationId: crypto.randomUUID() },
            );
            await live.current
              .refresh()
              .catch(() =>
                toast.showToast(
                  t(now.locale, 'app.desktopTranscription.layerActionFailed'),
                  'error',
                ),
              );
          }}
        />
      )),
  };
}
