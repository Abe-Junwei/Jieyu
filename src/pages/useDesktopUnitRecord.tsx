import { DesktopSegmentFormDialog, type SegmentFormIntent } from './DesktopSegmentFormDialog';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type SegmentFormRange,
  type UnitRecord,
  type UnitRecordUpdate,
} from '../app/desktopProjectReadPageAccess';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
import { featureFlags } from '../ai/config/featureFlags';
import { useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useToast } from '../contexts/ToastContext';
import { t, type Locale } from '../i18n';
import { isTextMenuLayer } from './desktopTranscriptionMenuContext';
import { unitRecordMarkItems } from './desktopUnitRecordMenu';

interface Input {
  recipientName?: (id: string) => string;
  showRecipients?: (id: string, anchor?: HTMLElement) => void;
  sessionId: string | null;
  manuscriptId: string | null;
  locale: Locale;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  refresh: () => Promise<unknown>;
}
export function useDesktopUnitRecord(input: Input) {
  const live = useRef(input);
  live.current = input;
  const flight = useRef(0);
  const writing = useRef(false);
  const pending = useRef<UnitRecordUpdate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const toast = useToast();
  const [record, setRecord] = useState<{
    unitId: string;
    textLayerId: string;
    formIntent?: SegmentFormIntent;
    formMenuAnchor?: HTMLElement;
    baseline: UnitRecord;
    sessionId: string;
    manuscriptId: string | null;
  } | null>(null);
  async function open(
    unitId: string,
    textLayerId: string,
    formIntent?: SegmentFormIntent,
    formMenuAnchor?: HTMLElement,
    recheck = false,
  ) {
    const { sessionId, manuscriptId, locale, desktopCall } = live.current;
    if (!sessionId || !desktopCall || writing.current) return;
    if (pending.current && record?.sessionId === sessionId && record.manuscriptId === manuscriptId)
      return;
    pending.current = null;
    const token = ++flight.current;
    try {
      const baseline = (await desktopCall(sessionId, 'units.record.get', {
        unitId,
        textLayerId,
        ...(formIntent ? { includeForms: true } : {}),
      })) as UnitRecord;
      if (
        token === flight.current &&
        live.current.sessionId === sessionId &&
        live.current.manuscriptId === manuscriptId
      ) {
        if (
          !recheck &&
          formIntent &&
          (!baseline.forms ||
            ('selection' in formIntent
              ? baseline.forms.body !== formIntent.selection.body
              : !baseline.forms.ranges.some((range) => range.id === formIntent.rangeId)))
        ) {
          toast.showToast(t(locale, 'app.desktopTranscription.formSelectionChanged'), 'error');
          return;
        }
        setError(false);
        setRecord({
          unitId,
          textLayerId,
          baseline,
          sessionId,
          manuscriptId,
          ...(formIntent ? { formIntent } : {}),
          ...(formMenuAnchor ? { formMenuAnchor } : {}),
        });
      }
    } catch {
      if (token === flight.current)
        toast.showToast(t(locale, 'app.desktopTranscription.layerActionFailed'), 'error');
    }
  }
  async function submit(patch: UnitRecordUpdate['patch'], formEdit?: UnitRecordUpdate['formEdit']) {
    const { desktopCall, sessionId, manuscriptId, locale, refresh } = live.current;
    if (
      !desktopCall ||
      !record ||
      sessionId !== record.sessionId ||
      manuscriptId !== record.manuscriptId ||
      writing.current
    )
      return;
    writing.current = true;
    setBusy(true);
    setError(false);
    const payload = pending.current ?? {
      unitId: record.unitId,
      textLayerId: record.textLayerId,
      baseline: record.baseline,
      operationId: crypto.randomUUID(),
      patch,
      ...(formEdit ? { formEdit } : {}),
    };
    let saved = false;
    try {
      if (!pending.current) {
        try {
          await desktopCall(sessionId, 'units.record.update', payload);
          saved = true;
        } catch {
          pending.current = payload;
        }
      }
      if (!saved) {
        const receipt = (await desktopCall(sessionId, 'units.inspectEdit', {
          operationId: payload.operationId,
          kind: 'unitRecord',
          payload,
        })) as { status: string };
        saved = receipt.status === 'committed';
        if (receipt.status === 'not-submitted' || receipt.status === 'conflict') {
          pending.current = null;
          setError(true);
        }
      }
      if (saved) {
        pending.current = null;
        setRecord(null);
        if (live.current.sessionId === sessionId && live.current.manuscriptId === manuscriptId) {
          try {
            await refresh();
          } catch {
            toast.showToast(t(locale, 'app.desktopTranscription.commandRefreshFailed'), 'error');
          }
        }
      }
    } catch {
      pending.current = payload;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  async function setFields(
    target: { unitId: string; textLayerId: string },
    patch: UnitRecordUpdate['patch'],
  ) {
    const { sessionId, manuscriptId, desktopCall, refresh, locale } = live.current;
    if (!sessionId || !desktopCall || writing.current || pending.current) return;
    writing.current = true;
    try {
      const baseline = (await desktopCall(sessionId, 'units.record.get', target)) as UnitRecord;
      if (live.current.sessionId !== sessionId || live.current.manuscriptId !== manuscriptId)
        return;
      await createDesktopClient({ desktopCall }).updateUnitRecord(sessionId, {
        ...target,
        baseline,
        operationId: crypto.randomUUID(),
        patch,
      });
    } catch (error) {
      toast.showToast(
        t(
          locale,
          error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN
            ? 'app.desktopTranscription.recordSaveUnknown'
            : 'app.desktopTranscription.layerActionFailed',
        ),
        'error',
      );
      return;
    } finally {
      writing.current = false;
    }
    if (live.current.sessionId === sessionId && live.current.manuscriptId === manuscriptId)
      await refresh().catch(() =>
        toast.showToast(t(locale, 'app.desktopTranscription.commandRefreshFailed'), 'error'),
      );
  }
  const reloadForm = () =>
    record &&
    open(record.unitId, record.textLayerId, record.formIntent, record.formMenuAnchor, true);
  return {
    paint(
      unit:
        | {
            id: string;
            parentUnitId?: string | null;
            recipientIds?: string[];
            audience?: 'everyone' | 'unknown' | null;
            grammarMark?: 'suspect' | 'ungrammatical';
            formRanges?: SegmentFormRange[];
          }
        | undefined,
      layer: { id: string; contentType?: string; modality?: string } | undefined,
      guard: (ids: readonly string[], action: () => void) => void,
    ) {
      if (!featureFlags.desktopLayerRecordsEnabled || !unit || !layer || !isTextMenuLayer(layer))
        return {};
      return {
        recipientLabel: unit.audience
          ? t(
              input.locale,
              unit.audience === 'everyone'
                ? 'app.desktopTranscription.recipientEveryone'
                : 'app.desktopTranscription.recipientUnknown',
            )
          : (unit.recipientIds ?? [])
              .map((id) => input.recipientName?.(id))
              .filter(Boolean)
              .join(', '),
        ...(unit.grammarMark ? { grammarMark: unit.grammarMark } : {}),
        ...(layer.contentType === 'transcription'
          ? {
              formRanges: unit.formRanges ?? [],
              onOpenForm: (rangeId: string) =>
                guard([unit.id], () => void open(unit.id, layer.id, { rangeId })),
            }
          : {}),
        onOpenRecord: (anchor?: HTMLElement) =>
          featureFlags.desktopInterlocutorsEnabled && unit.parentUnitId
            ? toast.showToast(t(input.locale, 'app.interlocutor.inherited'), 'info')
            : guard([unit.id], () => input.showRecipients?.(unit.parentUnitId ?? unit.id, anchor)),
      };
    },
    menu(
      unitId: string,
      layerId: string,
      grammar: boolean,
      unit:
        { grammarMark?: 'suspect' | 'ungrammatical'; formRanges?: SegmentFormRange[] } | undefined,
      guard: (action: () => void) => void,
      selection?: FormTextSelection,
      formMenuAnchor?: HTMLElement,
    ) {
      if (!featureFlags.desktopLayerRecordsEnabled) return [];
      const entries =
        selection && grammar
          ? (['actual', 'target'] as const).map((side) => ({
              label: t(
                input.locale,
                side === 'actual'
                  ? 'app.desktopTranscription.formSetActual'
                  : 'app.desktopTranscription.formSetTarget',
              ),
              onClick: () => guard(() => void open(unitId, layerId, { selection, side })),
            }))
          : [];
      return [
        ...entries,
        ...(grammar
          ? unitRecordMarkItems({
              locale: input.locale,
              unit,
              onForm: (rangeId) =>
                guard(() => void open(unitId, layerId, { rangeId }, formMenuAnchor)),
              onGrammar: (value) =>
                guard(
                  () => void setFields({ unitId, textLayerId: layerId }, { ungrammatical: value }),
                ),
            })
          : []),
      ];
    },
    dialog:
      record &&
      input.desktopCall &&
      input.sessionId === record.sessionId &&
      input.manuscriptId === record.manuscriptId ? (
        record.formIntent && record.baseline.forms ? (
          <DesktopSegmentFormDialog
            key={`${record.sessionId}:${record.unitId}:${record.textLayerId}:form`}
            locale={input.locale}
            state={record.baseline.forms}
            intent={record.formIntent}
            returnFocus={record.formMenuAnchor}
            onReload={reloadForm}
            onCancel={() => setRecord(null)}
            busy={busy}
            pending={pending.current !== null}
            error={error}
            onSubmit={(edit) => void submit({}, edit)}
          />
        ) : null
      ) : null,
  };
}
