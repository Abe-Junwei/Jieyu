import { useCallback, useEffect, useState } from 'react';
import {
  createDesktopClient,
  type ProjectBridge,
  type ProjectLanguage,
  type ProjectOrthography,
  type Speaker,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';

export function useDesktopSpeakerCatalog(
  host: DesktopReadHost,
  sessionId: string,
  allLanguages = false,
) {
  const locale = useLocale();
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [languages, setLanguages] = useState<ProjectLanguage[]>([]);
  const [orthographies, setOrthographies] = useState<ProjectOrthography[]>([]);
  const [bridges, setBridges] = useState<ProjectBridge[]>([]);
  const [speakerId, setSpeakerId] = useState<string | null>(null);
  const [languageId, setLanguageId] = useState<string | null>(null);
  const [orthographyId, setOrthographyId] = useState<string | null>(null);
  const [bridgeId, setBridgeId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (preferred?: {
      speakerId?: string | undefined;
      languageId?: string | undefined;
      orthographyId?: string | undefined;
      bridgeId?: string | undefined;
    }) => {
      const api = createDesktopClient({ desktopCall: host.desktopCall });
      const [nextSpeakers, nextLanguages, nextBridges] = await Promise.all([
        api.listSpeakers(sessionId),
        api.listLanguages(sessionId),
        api.listBridges(sessionId),
      ]);
      const language =
        nextLanguages.find((item) => item.id === preferred?.languageId) ?? nextLanguages[0] ?? null;
      const nextOrthographies = allLanguages
        ? (
            await Promise.all(nextLanguages.map((row) => api.listOrthographies(sessionId, row.id)))
          ).flat()
        : language === null
          ? []
          : await api.listOrthographies(sessionId, language.id);
      setLoaded(true);
      setSpeakers(nextSpeakers);
      setLanguages(nextLanguages);
      setBridges(nextBridges);
      setOrthographies(nextOrthographies);
      setLanguageId(language?.id ?? null);
      setSpeakerId(preferred?.speakerId ?? nextSpeakers[0]?.id ?? null);
      setOrthographyId(preferred?.orthographyId ?? nextOrthographies[0]?.id ?? null);
      setBridgeId(preferred?.bridgeId ?? nextBridges[0]?.id ?? null);
    },
    [host, sessionId, allLanguages],
  );

  useEffect(() => {
    let cancelled = false;
    void load().catch(() => {
      if (!cancelled) setError(t(locale, 'app.desktopRead.loadFailed'));
    });
    return () => {
      cancelled = true;
    };
  }, [load, locale]);

  const fail = (error: unknown) => {
    if (error instanceof Error && error.message === 'speaker assign is empty') return;
    if (error instanceof Error && error.message.includes('revision conflict')) {
      setError(t(locale, 'app.directory.failed'));
      return;
    }
    setError(t(locale, 'app.desktopRead.loadFailed'));
  };

  return {
    loaded,
    speakers,
    languages,
    orthographies,
    bridges,
    speakerId,
    languageId,
    orthographyId,
    bridgeId,
    error,
    selectSpeaker: setSpeakerId,
    selectLanguage: (id: string) => {
      setError('');
      void load({ languageId: id, speakerId: speakerId ?? undefined }).catch(fail);
    },
    selectOrthography: setOrthographyId,
    selectBridge: setBridgeId,
    createSpeaker: (name: string) => {
      const trimmed = name.trim();
      if (trimmed.length === 0) return Promise.resolve();
      setError('');
      return createDesktopClient({ desktopCall: host.desktopCall })
        .createSpeaker(sessionId, { name: trimmed })
        .then((speaker) => load({ speakerId: speaker.id, languageId: languageId ?? undefined }))
        .catch(fail);
    },
    saveNote: (speaker: Speaker, text: string) => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return Promise.resolve();
      setError('');
      return createDesktopClient({ desktopCall: host.desktopCall })
        .patchSpeaker(sessionId, {
          operationId: noteOperationId(),
          id: speaker.id,
          notes: { expectedRevision: speaker.revisions.notes, value: { zh: trimmed } },
        })
        .then(() => load({ speakerId: speaker.id, languageId: languageId ?? undefined }))
        .catch(fail);
    },
    saveLanguage: (id: string, value: string) => {
      const expectedRevision = languages.find((row) => row.id === id)?.revision;
      if (expectedRevision === undefined) {
        setError(t(locale, 'app.directory.failed'));
        return Promise.resolve();
      }
      setError('');
      return createDesktopClient({ desktopCall: host.desktopCall })
        .updateLanguage(sessionId, {
          id,
          expectedRevision,
          change: { action: 'profile', fields: {}, rename: { locale: 'zh', value } },
        })
        .then(() => load({ speakerId: speakerId ?? undefined, languageId: id }))
        .catch(fail);
    },
    saveOrthography: (id: string, scriptTag: string) => {
      const expectedRevision = orthographies.find((row) => row.id === id)?.revision;
      if (expectedRevision === undefined) {
        setError(t(locale, 'app.directory.failed'));
        return Promise.resolve();
      }
      setError('');
      return createDesktopClient({ desktopCall: host.desktopCall })
        .updateOrthography(sessionId, { id, scriptTag, expectedRevision })
        .then(() =>
          load({
            speakerId: speakerId ?? undefined,
            languageId: languageId ?? undefined,
            orthographyId: id,
          }),
        )
        .catch(fail);
    },
    saveBridge: (id: string, rules: string) => {
      setError('');
      let parsed: unknown;
      try {
        parsed = JSON.parse(rules);
      } catch {
        setError(t(locale, 'app.desktopRead.loadFailed'));
        return Promise.resolve();
      }
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setError(t(locale, 'app.desktopRead.loadFailed'));
        return Promise.resolve();
      }
      const b = bridges.find((v) => v.id === id);
      const sourceRevision = orthographies.find((v) => v.id === b?.sourceOrthographyId)?.revision;
      const targetRevision = orthographies.find((v) => v.id === b?.targetOrthographyId)?.revision;
      if (
        !b ||
        b.engine !== 'table-map' ||
        (b.status !== 'draft' && b.status !== 'active') ||
        sourceRevision === undefined ||
        targetRevision === undefined
      ) {
        fail(null);
        return Promise.resolve();
      }
      return createDesktopClient({ desktopCall: host.desktopCall })
        .updateBridge(sessionId, {
          id,
          expectedRevision: b.revision,
          engine: 'table-map',
          status: b.status,
          sourceOrthographyId: b.sourceOrthographyId,
          targetOrthographyId: b.targetOrthographyId,
          sourceRevision,
          targetRevision,
          sampleCases: b.sampleCases.map((s) => ({
            input: s.input,
            expectedOutput: s.expectedOutput!,
          })),
          rules: parsed as Record<string, unknown>,
        })
        .then(() =>
          load({
            speakerId: speakerId ?? undefined,
            languageId: languageId ?? undefined,
            bridgeId: id,
          }),
        )
        .catch(fail);
    },
  };
}

function noteOperationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `speaker-note-${Date.now()}`;
}
