import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  ProjectCreationResult,
  ProjectCreationRecovery,
} from '../desktop/projectCreationTypes';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { projectCreationName } from '../desktop/projectCreationName';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import {
  creationFields,
  type CreationLanguageLists,
  type CreationRole,
  type SelectedCreationLanguage,
} from './desktopProjectCreationDraft';
import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { t, useLocale, type DictKey } from '../i18n';

export function useDesktopProjectCreationController(
  host: DesktopReadHost,
  onOpened: (id: string) => void,
  onClose: () => void,
  recovery?: Extract<ProjectCreationRecovery, { status: 'granted' }>,
) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  const [error, setError] = useState<DictKey | null>(null);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [invalidName, setInvalidName] = useState(false);
  const [name, setName] = useState(recovery?.name ?? '');
  const [location, setLocation] = useState<{ grantId: string; parentPath: string } | null>(
    recovery ? { grantId: recovery.grantId, parentPath: recovery.parentPath } : null,
  );
  const [lists, setLists] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [localLanguages, setLocalLanguages] = useState<CreationCatalogLanguage[]>([]);
  const [result, setResult] = useState<ProjectCreationResult | null>(recovery?.result ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(clearToast, [name, location, lists, clearToast]);
  const live = useRef(false);
  const epoch = useRef(0);
  const pending = useRef(false);
  const session = useRef(readOpenProjectSession());
  useEffect(() => {
    live.current = true;
    const seen = ++epoch.current;
    return () => {
      live.current = false;
      epoch.current = seen + 1;
    };
  }, []);
  useEffect(() => {
    if (!busy && result === null) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) => host.reportTextClose?.('stay', token));
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [busy, result, host]);
  const notify = setError;
  const current = (seen: number) =>
    live.current && epoch.current === seen && readOpenProjectSession() === session.current;
  const run = async (work: (isCurrent: () => boolean) => Promise<void>) => {
    if (pending.current) return;
    const seen = epoch.current;
    pending.current = true;
    setError(null);
    setBusy(true);
    try {
      await work(() => current(seen));
    } catch {
      if (current(seen)) notify('app.creation.failed');
    } finally {
      if (live.current && epoch.current === seen) {
        pending.current = false;
        setBusy(false);
      }
    }
  };
  const adopt = async (next: ProjectCreationResult, isCurrent: () => boolean) => {
    if (!isCurrent()) return;
    if (next.state === 'committed' && !next.needsCleanup && location && host.openCreatedProject) {
      const opened = await host.openCreatedProject(location.grantId);
      if (!isCurrent()) return;
      if (opened.status === 'opened') {
        if (opened.recentProjectsUnavailable)
          showToast(t(locale, 'app.dashboard.preferencesWarning'), 'warning');
        onOpened(opened.sessionId);
        return;
      }
      setResult(next);
      notify(opened.status === 'stale' ? 'app.creation.expired' : 'app.creation.openFailed');
      return;
    }
    if (next.state === 'rejected') {
      setResult(null);
      notify(
        next.code === 'target-exists'
          ? 'app.creation.targetExists'
          : next.code === 'not-delivered'
            ? 'app.creation.notDelivered'
            : next.code === 'unsupported-format'
              ? 'app.creation.unsupported'
              : 'app.creation.invalid',
      );
      return;
    }
    if (next.state === 'stale' || next.state === 'expired') {
      setLocation(null);
      setResult(null);
      notify('app.creation.expired');
      return;
    }
    if (
      next.state === 'cancelled' ||
      next.state === 'abandoned' ||
      next.state === 'closed-committed'
    ) {
      onClose();
      return;
    }
    setResult(next);
  };
  const choose = () =>
    run(async (isCurrent) => {
      if (!host.chooseProjectCreationParent) throw new Error('unavailable');
      const picked = await host.chooseProjectCreationParent(session.current);
      if (!isCurrent() || picked.status === 'cancelled') return;
      if (picked.status === 'granted') setLocation(picked);
      else
        notify(picked.status === 'stale' ? 'app.creation.expired' : 'app.creation.locationFailed');
    });
  const command = (action: 'inspect' | 'resume' | 'cancel' | 'abandon') =>
    run(async (isCurrent) => {
      if (!location || !host.projectCreationCommand) throw new Error('unavailable');
      await adopt(await host.projectCreationCommand(location.grantId, action), isCurrent);
    });
  const submit = () => {
    setValidationAttempt((value) => value + 1);
    try {
      projectCreationName(name);
    } catch {
      setInvalidName(true);
      setError(null);
      return;
    }
    if (!location || !lists.object.length || !lists.working.length) {
      setError(null);
      return;
    }
    void run(async (isCurrent) => {
      if (!host.createConfiguredProject) throw new Error('unavailable');
      setResult({ state: 'unknown' });
      await adopt(
        await host.createConfiguredProject(location.grantId, creationFields(name, lists)),
        isCurrent,
      );
    });
  };
  const setDialects = (
    role: CreationRole,
    parentId: string,
    rows: readonly SelectedCreationLanguage[],
  ) => {
    setLists((previous) => {
      const all = [...previous.object, ...previous.working];
      const selected = new Map<string, SelectedCreationLanguage>();
      for (const row of rows) {
        const candidate = row.language;
        const match =
          row.language.parentId === parentId
            ? row
            : all.find(
                ({ language }) =>
                  language.parentId === parentId &&
                  language.iso6393 === candidate.iso6393 &&
                  language.label === candidate.label,
              );
        const dialect = match ?? {
          ...row,
          catalogDraftId: candidate.draftId,
          language: { ...candidate, draftId: crypto.randomUUID(), parentId },
        };
        selected.set(dialect.language.draftId, dialect);
      }
      return {
        ...previous,
        [role]: [
          ...previous[role].filter(({ language }) => language.parentId !== parentId),
          ...selected.values(),
        ],
      };
    });
  };
  return {
    error,
    validationAttempt,
    name,
    invalidName,
    setName: (value: string) => {
      setInvalidName(false);
      setName(value);
    },
    location,
    lists,
    setLists,
    setDialects,
    localLanguages,
    result,
    busy,
    choose,
    submit,
    command,
    register: (role: CreationRole, language: CreationCatalogLanguage) => {
      const known =
        [...lists.object, ...lists.working].find((row) => row.language.draftId === language.draftId)
          ?.language ??
        localLanguages.find((row) => row.draftId === language.draftId) ??
        language;
      setLocalLanguages((previous) =>
        previous.some((row) => row.draftId === known.draftId) ? previous : [...previous, known],
      );
      setLists((previous) => ({
        ...previous,
        [role]: previous[role].some((row) => row.language.draftId === known.draftId)
          ? previous[role]
          : [...previous[role], { language: known, orthographyId: null }],
      }));
    },
    close: () => {
      if (pending.current) return;
      if (result === null || (result.state === 'unknown' && result.reason === 'unverified'))
        onClose();
    },
  };
}
