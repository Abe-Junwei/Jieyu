import { useEffect, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { useToast } from '../contexts/ToastContext';
import { useLocale, t } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  ConversionInput,
  ConversionCommit,
  ConversionResult,
  ConversionPreview,
  ConversionOptions,
} from '../types/orthographyConversion';
import { validDesktopField } from './desktopCustomFieldDraft';
import { defaults, labels, suggestName, nameIssue, settingsStatus } from './conversionLabels';
import { labelOf } from './desktopOrthographyLabels';
import { ConversionSettings } from './ConversionSettings';
import { ConversionPreviewBody } from './ConversionPreviewBody';
import '../styles/pages/conversion-dialog.css';

type Operation = { input: ConversionCommit; id: string };
type Props = {
  options: ConversionOptions;
  sessionId: string;
  manuscriptId: string;
  inputLayerId: string;
  call: NonNullable<DesktopReadHost['desktopCall']>;
  close: () => void;
  finish: (result: ConversionResult, name: string, hostId: string) => void;
  layers: readonly { id: string; name?: Record<string, string> }[];
};
export function ConversionDialog({
  sessionId,
  manuscriptId,
  inputLayerId,
  call,
  close,
  finish,
  layers,
  options: initial,
}: Props) {
  const locale = useLocale(),
    l = labels(locale),
    toast = useToast();
  const [options, setOptions] = useState(initial);
  const [input, setInput] = useState(() => defaults(manuscriptId, inputLayerId, options, locale));
  const [view, setView] = useState<{
    result: ConversionPreview;
    page: number;
    input: ConversionInput;
  } | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Operation | null>(null);
  const [busy, setBusy] = useState(false);
  const renamed = useRef(false);
  const lock = useRef(false);
  const outstanding = useRef<Operation | null>(null);
  const alive = useRef(true);
  const dismiss = toast.dismissToast;
  const toastKey = 'conversion-' + inputLayerId;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      dismiss(toastKey);
    };
  }, [dismiss, toastKey]);
  const client = createDesktopClient({ desktopCall: call });
  const clean = { ...input, name: input.name.trim().normalize() };
  const nameError = nameIssue(clean, options, locale);
  const errors: string[] = [];
  let missing = 0;
  const stale = error === 'stale';
  const result = view?.result;
  for (const def of result?.definitions ?? []) {
    const value = input.fieldValues[def.id];
    if (value === undefined) missing++;
    else if (
      !validDesktopField(def, value) ||
      (result?.invalidFields.includes(def.id) && view?.input.fieldValues[def.id] === value)
    )
      errors.push(def.id);
  }
  const dirty = view && view.input !== input;
  const check =
    !view ||
    error === 'conflict' ||
    error === 'previewError' ||
    dirty ||
    stale ||
    missing > 0 ||
    errors.length > 0;
  const frozen = !!pending || busy;
  const disabled =
    busy ||
    (!pending &&
      (view
        ? !stale && (!!result?.blocked || !!missing || !!errors.length)
        : !!nameError || !input.targets.length));
  const change = (draft: ConversionInput) => {
    setInput(draft);
    setError('');
  };
  const configure = (draft: ConversionInput, available = options) => {
    if (draft.name !== input.name) renamed.current = true;
    change(renamed.current ? draft : suggestName(draft, available, locale));
  };
  async function run(task: () => Promise<void>) {
    if (lock.current || !alive.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch {
      setError('previewError');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function preview(page: number, paging = false) {
    await run(async () => {
      const fresh = await client.loadConversion(sessionId, { inputLayerId });
      setOptions(fresh);
      const targets = clean.targets.filter((target) =>
        fresh.directions.some(
          (d) => d.languageId === target.languageId && d.targetId === target.targetId,
        ),
      );
      if (targets.length !== clean.targets.length) {
        const fallback = defaults(manuscriptId, inputLayerId, fresh, locale);
        configure(
          { ...input, targets: fresh.members.length === 1 ? fallback.targets : targets },
          fresh,
        );
        setView(null);
        setError('lost');
        return;
      }
      let next = await client.previewConversion(sessionId, clean, page, !paging);
      if (paging && view?.result.baseline !== next.baseline) {
        setError('stale');
        return;
      }
      const fieldValues = Object.fromEntries(
        Object.entries(clean.fieldValues).filter(([id]) =>
          next.definitions.some((def) => def.id === id),
        ),
      );
      const reviewed = { ...clean, fieldValues };
      if (Object.keys(fieldValues).length !== Object.keys(clean.fieldValues).length)
        next = await client.previewConversion(sessionId, reviewed, page, !paging);
      setInput(reviewed);
      setView({ input: reviewed, page: next.page ?? page, result: next });
    });
  }
  async function submit(operation: Operation, query: boolean) {
    if (!result || (query && outstanding.current !== operation)) return;
    await run(async () => {
      let receipt: ConversionResult | null;
      try {
        receipt = query
          ? await client.queryConversion(sessionId, operation.input, operation.id)
          : await client.commitConversion(sessionId, operation.input, operation.id);
      } catch (caught) {
        if (!alive.current) return;
        if (caught instanceof Error && caught.message === 'operation id conflict') {
          dismiss(toastKey);
          outstanding.current = null;
          setPending(null);
          setError('conflict');
          return;
        }
        if (
          !query &&
          caught instanceof Error &&
          caught.message.includes('conversion preview stale')
        ) {
          setError('stale');
          return;
        }
        outstanding.current = operation;
        setPending(operation);
        toast.showToast(l('unknown'), 'warning', 0, toastKey, {
          actionLabel: l('query'),
          onAction: () => void submit(operation, true),
        });
        return;
      }
      if (!alive.current) return;
      dismiss(toastKey);
      outstanding.current = null;
      setPending(null);
      if (!receipt) {
        setError('failed');
        return;
      }
      finish(receipt, operation.input.name, result.hostLayerId);
    });
  }
  const go = () => {
    if (pending) return void submit(pending, true);
    if (check) return void preview(0);
    if (result)
      void submit(
        { input: { ...clean, baseline: result.baseline }, id: crypto.randomUUID() },
        false,
      );
  };
  const action = pending
    ? 'query'
    : !view
      ? 'preview'
      : check
        ? 'again'
        : error === 'failed'
          ? 'retry'
          : 'generate';
  const host = labelOf(options.hostName, locale);
  const status = pending
    ? l('unknown')
    : error
      ? l(error)
      : result
        ? l('count', { host, count: result.total })
        : l(settingsStatus(input, options, nameError));
  return (
    <ModalPanel
      isOpen
      title={l(view ? 'summary' : 'title')}
      onClose={() => {
        if (!frozen) close();
      }}
      closeDisabled={frozen}
      className="conversion-dialog"
      bodyClassName="conversion-body"
      footerClassName="conversion-feedback"
      footer={
        <>
          <span
            role={error ? 'alert' : 'status'}
            className={
              pending || stale
                ? 'conversion-warning'
                : error
                  ? 'conversion-error'
                  : 'conversion-note'
            }
          >
            {status}
          </span>
          <PanelButton variant="subtle" disabled={frozen} onClick={close}>
            {t(locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton variant="primary" disabled={disabled} onClick={go}>
            {l(action)}
          </PanelButton>
        </>
      }
    >
      <fieldset disabled={frozen} inert={frozen}>
        {view ? (
          <ConversionPreviewBody
            options={options}
            input={input}
            result={view.result}
            page={view.page}
            turn={(page) => void preview(page, true)}
            edit={() => {
              setView(null);
              setError('');
            }}
            change={(fieldValues) => change({ ...input, fieldValues })}
            sessionId={sessionId}
            call={call}
            errors={errors}
            missing={missing}
            dirty={!!dirty}
            stale={stale}
            busy={frozen}
          />
        ) : (
          <ConversionSettings
            options={options}
            input={input}
            change={configure}
            error={nameError}
            layers={layers}
          />
        )}
      </fieldset>
    </ModalPanel>
  );
}
