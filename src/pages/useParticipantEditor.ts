import { useLayoutEffect, useState, useRef } from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type ParticipantDetail,
  type ParticipantSave,
  type ParticipantData,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { normalizeParticipantFields, validateParticipantFields } from './ParticipantFieldsModel';
import type { useProjectRecordLeave } from './useProjectRecordLeave';
import { t, useLocale } from '../i18n';

export type ParticipantContext = {
  host: DesktopReadHost;
  sessionId: string;
  leave: ReturnType<typeof useProjectRecordLeave>;
  onParticipantEdit: (active: boolean) => void;
};
function snapshot(data: ParticipantData) {
  return JSON.stringify(
    { ...data, projectRoles: data.projectRoles.slice().sort() },
    (_key, value: unknown) => {
      // JSON would merge an invalid numeric draft with a saved null.
      if (typeof value === 'number' && !Number.isFinite(value)) return String(value);
      if (value && typeof value === 'object' && !Array.isArray(value))
        return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
      return value;
    },
  );
}
function message(reason: string) {
  if (reason.includes('stale') || reason.includes('restricted')) return 'stale';
  if (reason.includes('referenced')) return 'blocked';
  if (reason.includes('role conflict')) return 'duplicate';
  if (reason.includes('proof')) return 'proof';
  if (reason.includes('code conflict') || reason.includes('invalid code')) return 'code';
  return 'invalid';
}
export function useParticipantEditor(
  { host, sessionId, leave, onParticipantEdit }: ParticipantContext,
  detail: ParticipantDetail,
  initialRole: string,
  finish: (id: string | null) => void,
  reset: () => void,
) {
  const locale = useLocale();
  const [data, setData] = useState(() =>
    initialRole ? { ...detail.data, projectRoles: [initialRole] } : detail.data,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<
    ReturnType<typeof message> | 'unknown' | 'checkFailed' | 'retry' | 'saveEvidenceFailed' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<ParticipantSave | null>(null);
  const live = useRef(false);
  const pending = useRef(false);
  const dirty = detail.id === null || snapshot(data) !== snapshot(detail.data);
  const locked = busy || !!request;
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      onParticipantEdit(false);
    };
  }, [onParticipantEdit]);
  useLayoutEffect(() => {
    onParticipantEdit(dirty || locked);
  }, [dirty, locked, onParticipantEdit]);
  function onChange(next: ParticipantData) {
    if (locked || pending.current) return;
    setData(next);
    if (
      next.evidence.some((entry) => entry.local && error === 'candidate/' + entry.local.candidateId)
    )
      return;
    setProblem(null);
    setError(null);
  }
  function cancel() {
    if (locked || pending.current) return;
    leave.clear();
    setData(detail.data);
    setError(null);
    setProblem(null);
    reset();
  }
  async function submit(action: ParticipantSave['action'] = 'save') {
    if (pending.current || detail.restricted) return;
    if (!request && action === 'save') {
      const invalid = validateParticipantFields(data, detail);
      if (invalid) {
        setError(invalid);
        setProblem('invalid');
        return 'invalid' as const;
      }
    }
    const attempt: ParticipantSave = request ?? {
      id: detail.id,
      basis: detail.basis,
      operationId: globalThis.crypto.randomUUID(),
      ...(action === 'save' ? { action, data: normalizeParticipantFields(data) } : { action }),
    };
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    pending.current = true;
    setBusy(true);
    setError(null);
    let saved: { id: string };
    try {
      if (request) {
        const inspection = await client.inspectParticipant(sessionId, attempt);
        if (!live.current) return;
        if (inspection.status !== 'committed') {
          if (inspection.status === 'not-submitted') {
            setRequest(null);
            setProblem('retry');
            return 'saveFailed' as const;
          }
          setProblem('checkFailed');
          return 'saveUnknown' as const;
        }
        saved = inspection.result as { id: string };
      } else saved = await client.saveParticipant(sessionId, attempt);
    } catch (e) {
      if (!live.current) return;
      const reason = e instanceof Error ? e.message : '';
      if (request || reason === EDIT_OUTCOME_UNKNOWN) {
        setRequest(attempt);
        setProblem(request ? 'checkFailed' : 'unknown');
        return 'saveUnknown' as const;
      } else {
        const issue = message(reason);
        const candidate = data.evidence.find(
          ({ local }) =>
            local && reason.includes('participant candidate stale ' + local.candidateId),
        );
        if (candidate?.local) {
          setError('candidate/' + candidate.local.candidateId);
          setProblem('proof');
          return;
        }
        setProblem(
          issue === 'invalid' && data.evidence.some((entry) => entry.local)
            ? 'saveEvidenceFailed'
            : issue,
        );
        if (issue === 'code') setError('code');
        if (issue === 'stale') return 'conflict' as const;
      }
      return;
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
    void emitDesktopDomainEvent({ type: 'project.contentsChanged', sessionId });
    if (!live.current) return;
    setRequest(null);
    setProblem(null);
    finish(attempt.action === 'delete' ? null : saved.id);
    leave.resume();
    return 'saved' as const;
  }
  useLayoutEffect(() => {
    const editor = {
      busy,
      drafts:
        dirty || request
          ? [
              {
                area: t(locale, 'app.projectClose.person'),
                version: data,
                unknown: !!request,
                conflict: problem === 'stale',
                save: async () =>
                  (await submit()) ??
                  (request ? ('saveUnknown' as const) : ('saveFailed' as const)),
              },
            ]
          : [],
    };
    leave.closeRecord.current = editor;
    return () => {
      if (leave.closeRecord.current === editor) leave.closeRecord.current = null;
    };
  });
  const status =
    problem === 'code'
      ? t(locale, 'app.participantField.codeError')
      : problem === 'saveEvidenceFailed'
        ? t(locale, 'app.participantField.saveEvidenceFailed')
        : problem
          ? t(locale, `app.participant.${problem}`)
          : null;
  return {
    data,
    busy,
    locked,
    dirty,
    retry: problem === 'saveEvidenceFailed' || problem === 'retry',
    unknown: !!request,
    status,
    error,
    onChange,
    cancel,
    submit,
  };
}
