import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type NamingPreset,
  type PresetChange,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale, type Locale } from '../i18n';

export interface ManagerProps {
  host: DesktopReadHost;
  sessionId: string;
  onClose: () => void;
  onChanged: (id: string) => void;
  createOnly?: boolean;
  candidateId?: string;
  continuousId?: string;
  extension?: string;
}
export const lastNumber = 999999999;
export function sample(prefix: string, n: number, extension: string) {
  return prefix.trim().toLowerCase() + String(n).padStart(4, '0') + extension;
}
export function draftOf(preset?: NamingPreset) {
  return {
    name: preset?.name ?? '',
    prefix: preset?.prefix ?? '',
    number: String(preset?.nextNumber ?? 1),
  };
}
export type Draft = ReturnType<typeof draftOf>;
type View =
  | { kind: 'list' }
  | { kind: 'confirm'; preset: NamingPreset; action: 'delete' | 'disable' }
  | { kind: 'editor'; preset?: NamingPreset; draft: Draft }
  | { kind: 'discard'; preset?: NamingPreset; draft: Draft };
type Errors = Partial<Record<keyof Draft, string>>;
function validate(locale: Locale, draft: Draft, rows: NamingPreset[], preset?: NamingPreset) {
  const errors: Errors = {};
  const name = draft.name.trim().normalize('NFC');
  const prefix = draft.prefix.trim();
  const number = Number(draft.number);
  const others = rows.filter((row) => row.id !== preset?.id);
  const conflict = others.find((row) => row.prefix === prefix.toLowerCase());
  if (!name) errors.name = t(locale, 'app.naming.manager.required');
  else if ([...name].length > 40) errors.name = t(locale, 'app.naming.manager.long');
  else if (/[\p{Cc}\p{Cs}]/u.test(name)) errors.name = t(locale, 'app.naming.manager.invalid');
  else if (others.some((row) => row.name.toLowerCase() === name.toLowerCase()))
    errors.name = t(locale, 'app.naming.manager.duplicate');
  if (!/^[A-Za-z0-9]{1,16}$/.test(prefix))
    errors.prefix = t(locale, 'app.naming.manager.badPrefix');
  else if (conflict)
    errors.prefix = tf(locale, 'app.naming.manager.duplicatePrefix', { name: conflict.name });
  if (!/^\d+$/.test(draft.number) || number < 1)
    errors.number = t(locale, 'app.naming.manager.positive');
  else if (number > lastNumber) errors.number = t(locale, 'app.naming.manager.max');
  else if (preset && number < preset.nextNumber)
    errors.number = tf(locale, 'app.naming.manager.min', { number: preset.nextNumber });
  return errors;
}

interface Pending {
  client: ReturnType<typeof createDesktopClient>;
  operationId: string;
  change: PresetChange;
}
export function usePresetManager({
  host,
  sessionId,
  onChanged,
  onClose,
  createOnly,
  candidateId,
}: ManagerProps) {
  const locale = useLocale();
  const client = useMemo(
    () =>
      createDesktopClient(
        { desktopCall: host.desktopCall },
        { inspectRepeatedEdit: true, checkOnly: () => true },
      ),
    [host.desktopCall],
  );
  const [view, setView] = useState<View>(
    createOnly ? { kind: 'editor', draft: draftOf() } : { kind: 'list' },
  );
  const [catalog, setCatalog] = useState<{ rows: NamingPreset[]; previews: Map<string, string> }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, refresh] = useState(0);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending>();
  const alive = useRef(false);
  const trigger = useRef('new');
  const saving = useRef(false);
  const rows = catalog?.rows ?? [];
  const errors: Errors =
    view.kind === 'editor'
      ? { ...validate(locale, view.draft, rows, view.preset), ...serverErrors }
      : {};
  const locked = busy || !!pending;
  const reload = () => {
    setLoadFailed(false);
    setCatalog(undefined);
    refresh((v) => v + 1);
  };
  useEffect(() => {
    alive.current = true;
    let active = true;
    void client
      .listNamingPresets(sessionId)
      .then(async (items) => {
        if (!active) return;
        const previews = new Map<string, string>();
        if (candidateId && !createOnly) {
          for (const row of items) {
            if (!active) return;
            if (!row.active || row.nextNumber > lastNumber) continue;
            try {
              const { displayName } = await client.previewPresetImport(sessionId, {
                candidateId,
                presetId: row.id,
                description: '',
              });
              previews.set(row.id, displayName);
            } catch (error) {
              previews.set(
                row.id,
                t(
                  locale,
                  String(error).includes('naming preset blocked')
                    ? 'app.naming.manager.blocked'
                    : 'app.naming.manager.unavailable',
                ),
              );
            }
          }
        }
        if (active) setCatalog({ rows: items, previews });
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [client, sessionId, version, candidateId, locale, createOnly]);

  function open(next: View, from?: string) {
    if (from) trigger.current = from;
    setMessage('');
    setServerErrors({});
    setView(next);
  }
  function leave() {
    if (locked) return;
    if (view.kind === 'discard') {
      setView({ ...view, kind: 'editor' });
      return;
    }
    if (view.kind === 'editor') {
      const initial = draftOf(view.preset);
      if ((Object.keys(initial) as (keyof Draft)[]).some((k) => initial[k] !== view.draft[k])) {
        setView({ ...view, kind: 'discard' });
        return;
      }
    }
    finish();
  }
  function finish() {
    if (createOnly || view.kind === 'list') onClose();
    else {
      open({ kind: 'list' });
      reload();
    }
  }
  function update(field: keyof Draft, value: string) {
    if (view.kind !== 'editor' || locked) return;
    setMessage('');
    setServerErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setView({ ...view, draft: { ...view.draft, [field]: value } });
  }
  async function save(request: Pending) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    const { change, operationId } = request;
    try {
      const result = await request.client.editNamingPreset(sessionId, change, operationId);
      if (!alive.current) return;
      setPending(undefined);
      const id = result?.id ?? (change.action === 'create' ? null : change.id);
      if (id) onChanged(id);
      if (createOnly) onClose();
      else {
        if (change.action === 'delete') trigger.current = 'new';
        if (change.action === 'enable' || change.action === 'disable') trigger.current = change.id;
        open({ kind: 'list' });
        reload();
      }
    } catch (error) {
      if (!alive.current) return;
      const text = String(error);
      if (text.includes(EDIT_OUTCOME_UNKNOWN)) {
        setPending(request);
        setMessage(t(locale, 'app.naming.manager.unknown'));
      } else {
        setPending(undefined);
        if (text.includes('preset prefix conflict'))
          setServerErrors({ prefix: t(locale, 'app.naming.manager.claimed') });
        else if (text.includes('preset name conflict'))
          setServerErrors({ name: t(locale, 'app.naming.manager.duplicate') });
        else if (text.includes('edit not submitted'))
          setMessage(t(locale, 'app.naming.manager.missing'));
        else if (/stale|missing|has been used/.test(text))
          setMessage(t(locale, 'app.naming.manager.stale'));
        else setMessage(t(locale, 'app.naming.manager.failed'));
      }
    } finally {
      saving.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function commit(change: PresetChange) {
    if (!locked) void save({ client, operationId: crypto.randomUUID(), change });
  }
  function submit() {
    if (view.kind !== 'editor' || !catalog || Object.keys(errors).length) return;
    const { draft, preset } = view;
    const fields = {
      name: draft.name.trim(),
      prefix: draft.prefix.trim().toLowerCase(),
      nextNumber: Number(draft.number),
    };
    if (!preset) commit({ action: 'create', ...fields });
    else commit({ action: 'update', id: preset.id, expectedRevision: preset.revision, ...fields });
  }
  return {
    view,
    catalog,
    rows,
    errors,
    serverErrors,
    locked,
    busy,
    loadFailed,
    message,
    trigger,
    pending,
    open,
    leave,
    finish,
    update,
    submit,
    commit,
    reload,
    check: () => {
      if (pending) void save(pending);
    },
  };
}
