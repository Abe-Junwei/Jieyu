import { useCallback, useEffect, useState, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type BatchRead,
  type BatchInput,
  type BatchKind,
} from '../app/desktopProjectReadPageAccess';
import { useLocale, t, type Locale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { useToast } from '../contexts/ToastContext';
import { projectLanguagePaths } from './projectLanguagePaths';
import { shownLanguageNames } from './shownLanguageNames';
import { displayPerson, termLabel } from './materialDraft';
import {
  batchFailure,
  type Field,
  initialDraft,
  activeFields,
  previewBatch,
  type Options,
} from './fieldworkBatchDraft';
export type BatchProps = {
  host: DesktopReadHost;
  sessionId: string;
  kind: BatchKind;
  items: { id: string; name: string }[];
  onClose: (saved: boolean) => void;
};
type Data = { read: BatchRead; options: Options };
async function loadData(
  { host, sessionId, kind, items }: Omit<BatchProps, 'onClose'>,
  locale: Locale,
): Promise<Data> {
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const project = await client.getProject(sessionId);
  if (!project) throw Error('missing project');
  const selection = { projectId: project.id, kind, ids: items.map((i) => i.id) };
  const [read, people, metadata, nodes] = await Promise.all([
    client.readFieldworkBatch(sessionId, selection),
    client.participantDirectory(sessionId),
    kind === 'asset' ? client.getProjectMetadata(sessionId, project.id) : null,
    kind === 'asset' ? client.listLanguages(sessionId) : [],
  ]);
  const first = read.targets[0]!;
  const { terms } = await client.materialOptions(sessionId, { kind, id: first.id });
  const paths = projectLanguagePaths(nodes, locale);
  const options: Options = {
    people: new Map(people.map((p) => [p.id, displayPerson(p)])),
    roles: new Map(),
    genres: new Map(),
    keywords: new Map(),
    languages: new Map(),
    languagePaths: paths,
    languageNames: shownLanguageNames(
      metadata ? { nodes, displays: metadata.languageDisplays ?? [] } : undefined,
      nodes.map((node) => node.id),
      locale,
    ),
  };
  for (const term of terms) {
    if (read.termRevisions[term.id] !== term.revision) throw Error('term changed');
    options[term.kind === 'role' ? 'roles' : term.kind === 'genre' ? 'genres' : 'keywords'].set(
      term.id,
      termLabel(locale, term),
    );
  }
  if (metadata) {
    for (const { languageId } of [...metadata.objectLanguages, ...metadata.workingLanguages]) {
      const node = paths.get(languageId);
      if (node) {
        options.languages.set(languageId, node.path);
      }
    }
  }
  return { read, options };
}
export function useFieldworkBatchController(props: BatchProps) {
  const { host, sessionId, onClose, items, kind } = props;
  const locale = useLocale();
  const { showToast, dismissToast } = useToast();
  const [draft, change] = useState(initialDraft);
  const [data, setData] = useState<Data>();
  const [state, set] = useState<'loading' | 'ready' | 'failed' | 'saving' | 'conflict' | 'unknown'>(
    'loading',
  );
  const [conflict, locate] = useState<{ name?: string | undefined; field?: Field | undefined }>({});
  const [leaving, leave] = useState(false);
  const request = useRef<{ attempt?: BatchInput; token?: symbol }>({});
  const locked = state === 'saving' || state === 'unknown';
  const dirty = activeFields(draft).length > 0;
  const blocker = useBlocker(locked || dirty);
  const live = useCallback(
    (token: symbol) => request.current.token === token && readOpenProjectSession() === sessionId,
    [sessionId],
  );
  const identify = useCallback(
    (e: unknown) => {
      const { field, target } = batchFailure(e, kind);
      locate({ name: items.find((item) => item.id === target)?.name, field });
    },
    [items, kind],
  );
  const reload = useCallback(async () => {
    const token = Symbol();
    request.current = { token };
    set('loading');
    try {
      const result = await loadData({ host, sessionId, kind, items }, locale);
      if (live(token)) {
        setData(result);
        set('ready');
        locate({});
      }
    } catch (e) {
      if (live(token)) {
        identify(e);
        set('failed');
      }
    }
  }, [host, sessionId, kind, items, locale, identify, live]);
  useEffect(() => {
    dismissToast('asset-form-success');
    void reload();
    return () => {
      request.current = {};
    };
  }, [reload, dismissToast]);
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (locked) blocker.reset();
      else leave(true);
    }
  }, [blocker, locked]);
  useEffect(() => {
    if (!dirty && !locked) return;
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', guard);
    const stop = host.onTextClose?.((token) => {
      if (!locked) leave(true);
      host.reportTextClose?.('stay', token);
    });
    return () => {
      window.removeEventListener('beforeunload', guard);
      stop?.();
    };
  }, [host, dirty, locked]);
  const preview = data ? previewBatch(data.read, draft, data.options) : undefined;
  async function save() {
    const check = request.current.attempt;
    if (check && state !== 'unknown') return;
    if (!check && (state !== 'ready' || !preview?.input || !preview.changes.length)) return;
    const input = check ?? { ...preview!.input!, operationId: crypto.randomUUID() };
    const token = Symbol();
    request.current = { token, attempt: input };
    set('saving');
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    try {
      if (check) {
        const receipt = await client.inspectFieldworkBatch(sessionId, input);
        if (!live(token)) return;
        if (receipt.status !== 'committed') {
          if (receipt.status === 'not-submitted') {
            request.current = { token };
            set('conflict');
          } else set('unknown');
          return;
        }
      } else await client.editFieldworkBatch(sessionId, input);
    } catch (e) {
      if (!live(token)) return;
      if (check || (e instanceof Error && e.message === EDIT_OUTCOME_UNKNOWN)) set('unknown');
      else {
        identify(e);
        request.current = { token };
        set('conflict');
      }
      return;
    }
    const refreshed = await emitDesktopDomainEvent({
      type: 'project.metadataSaved',
      sessionId,
    }).catch(() => false);
    if (!live(token)) return;
    onClose(true);
    showToast(
      t(locale, refreshed ? 'app.metadata.saved' : 'app.workspace.refreshAfterWrite'),
      refreshed ? 'success' : 'warning',
      refreshed ? undefined : 0,
      'asset-form-success',
    );
  }
  return {
    state,
    conflict,
    data,
    draft,
    change,
    preview,
    locked,
    leaving,
    reload,
    save,
    close() {
      if (!locked) {
        if (dirty) leave(true);
        else onClose(false);
      }
    },
    stay() {
      leave(false);
      if (blocker.state === 'blocked') blocker.reset();
    },
    discard() {
      onClose(false);
      if (blocker.state === 'blocked') blocker.proceed();
    },
  };
}
