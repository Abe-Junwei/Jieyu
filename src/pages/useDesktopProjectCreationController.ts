import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  ProjectCreationResult,
  ProjectCreationRecovery,
} from '../desktop/projectCreationTypes';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { dashboardTitle } from './desktopDashboardDisplay';
import { projectCreationName } from '../desktop/projectCreationName';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import {
  creationFields,
  type CreationLanguageLists,
  type CreationRole,
  type CreationVarieties,
  type CreationVariety,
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
  const [{ lists, varieties }, setDraft] = useState<{
    lists: CreationLanguageLists;
    varieties: CreationVarieties;
  }>({ lists: { object: [], working: [] }, varieties: {} });
  const [localLanguages, setLocalLanguages] = useState<CreationCatalogLanguage[]>([]);
  const [result, setResult] = useState<ProjectCreationResult | null>(recovery?.result ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(clearToast, [name, location, lists, varieties, clearToast]);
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
        await host.createConfiguredProject(
          location.grantId,
          creationFields(name, lists, varieties),
        ),
        isCurrent,
      );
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
    varieties,
    setRole: (role: CreationRole, members: CreationLanguageLists[CreationRole]) =>
      setDraft((previous) => {
        const lists = { ...previous.lists, [role]: members };
        const selected = new Set(
          [...lists.object, ...lists.working].map(({ language }) => language.draftId),
        );
        return {
          lists,
          varieties: Object.fromEntries(
            Object.entries(previous.varieties).filter(([id]) => selected.has(id)),
          ),
        };
      }),
    addScheme: (
      role: CreationRole,
      language: CreationCatalogLanguage,
      input: Pick<
        CreationCatalogLanguage['orthographies'][number]['definition'],
        'name' | 'scriptTag' | 'fields'
      >,
    ) => {
      const draftId = crypto.randomUUID();
      const label = dashboardTitle(input.name, locale).normalize('NFC');
      const updated: CreationCatalogLanguage = {
        ...language,
        orthographies: [
          ...language.orthographies,
          {
            draftId,
            label,
            definition: {
              languageId: language.draftId,
              name: { und: label },
              scriptTag: input.scriptTag,
              ...(input.fields && Object.keys(input.fields).length ? { fields: input.fields } : {}),
              sourceType: 'user-custom',
            },
          },
        ],
      };
      setLocalLanguages((previous) => [
        ...previous.filter((item) => item.draftId !== language.draftId),
        updated,
      ]);
      setDraft((previous) => {
        const members = (key: CreationRole) =>
          previous.lists[key].map((row) =>
            row.language.draftId === language.draftId
              ? { language: updated, orthographyId: key === role ? draftId : row.orthographyId }
              : row,
          );
        return { ...previous, lists: { object: members('object'), working: members('working') } };
      });
    },
    addVariety: (languageId: string, item: Omit<CreationVariety, 'draftId'>) => {
      const { name: value, dialectId } = item;
      const name = value.trim().normalize('NFC');
      if (!name) return;
      const draftId = crypto.randomUUID();
      setDraft((previous) => {
        const entries = previous.varieties[languageId] ?? [];
        if (dialectId && !entries.some((row) => !row.dialectId && row.draftId === dialectId))
          return previous;
        if (entries.some((entry) => entry.dialectId === dialectId && entry.name === name))
          return previous;
        const next = [...entries, { ...item, draftId, name }];
        return { ...previous, varieties: { ...previous.varieties, [languageId]: next } };
      });
    },
    removeVariety: (languageId: string, draftId: string) =>
      setDraft((previous) => ({
        ...previous,
        varieties: {
          ...previous.varieties,
          [languageId]: previous.varieties[languageId]?.filter(
            (entry) => entry.draftId !== draftId && entry.dialectId !== draftId,
          ),
        },
      })),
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
      setDraft((previous) => {
        const members = previous.lists[role];
        if (members.some((row) => row.language.draftId === known.draftId)) return previous;
        return {
          ...previous,
          lists: {
            ...previous.lists,
            [role]: [...members, { language: known, orthographyId: null }],
          },
        };
      });
    },
    close: () => {
      if (pending.current) return;
      if (result === null || (result.state === 'unknown' && result.reason === 'unverified'))
        onClose();
    },
  };
}
