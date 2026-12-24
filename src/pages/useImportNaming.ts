import { projectFileName } from '../utils/projectFileName';
import { useEffect, useState } from 'react';
import { createDesktopClient, type NamingPreset } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetFormSource } from './desktopAssetFormDraft';

type Client = ReturnType<typeof createDesktopClient>;
type Preview = Awaited<ReturnType<Client['previewFileImport'] | Client['previewPresetImport']>>;
function failure(error: unknown) {
  const message = String(error);
  for (const key of ['blocked', 'inactive', 'exhausted', 'invalid', 'conflict'] as const)
    if (message.includes('naming ') && message.includes(key)) return key;
  return 'failed' as const;
}
export function useImportNaming(
  host: DesktopReadHost,
  sessionId: string,
  source: AssetFormSource,
  newRecord: boolean,
) {
  const candidate =
    source.kind === 'import' && source.namingSession !== undefined ? source.candidate : null;
  const initial = source.kind === 'import' ? source.namingSession : null;
  const [presetId, select] = useState(initial ?? '');
  const [keep, setKeep] = useState(!!initial);
  const [description, setDescription] = useState('');
  const [manual, setManual] = useState<string>();
  const [generation, refresh] = useState(0);
  const [changed, setChanged] = useState(false);
  const [presets, setPresets] = useState<NamingPreset[]>();
  const [result, setResult] = useState<{
    key: string;
    value?: Preview;
    error?: ReturnType<typeof failure>;
  }>();
  const candidateId = candidate?.candidateId;
  const filename = projectFileName(candidate?.filename ?? '');
  const dot = filename.lastIndexOf('.');
  const extension = dot > 0 ? filename.slice(dot) : '';
  const active = !!candidateId && newRecord;
  const key = JSON.stringify([sessionId, candidateId, presetId, description, manual, generation]);
  const { desktopCall } = host;
  useEffect(() => {
    if (!candidateId) return;
    let disposed = false;
    void createDesktopClient({ desktopCall })
      .listNamingPresets(sessionId)
      .then((list) => {
        if (disposed) return;
        setPresets(list);
        if (presetId && !list.some((p) => p.id === presetId && p.active)) {
          select('');
          setKeep(false);
          setChanged(true);
        }
      })
      .catch(() => {
        if (!disposed) setPresets(undefined);
      });
    return () => {
      disposed = true;
    };
  }, [desktopCall, sessionId, candidateId, generation, presetId]);
  useEffect(() => {
    if (!active || !candidateId) return;
    let disposed = false;
    const timer = setTimeout(
      () => {
        const client = createDesktopClient({ desktopCall });
        const request = presetId
          ? client.previewPresetImport(sessionId, { candidateId, presetId, description })
          : client.previewFileImport(sessionId, {
              candidateId,
              ...(manual === undefined ? {} : { stem: manual }),
            });
        void request.then(
          (value) => {
            if (!disposed) setResult({ key, value });
          },
          (error) => {
            if (!disposed) setResult({ key, error: failure(error) });
          },
        );
      },
      manual !== undefined || description ? 120 : 0,
    );
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [active, candidateId, sessionId, key, desktopCall, description, manual, presetId]);
  if (!candidate) return null;
  const current = result?.key === key ? result : undefined;
  const value = current?.value;
  const displayName = value?.displayName ?? filename;
  const stem = manual ?? displayName.slice(0, displayName.length - extension.length);
  return {
    candidateId: candidate.candidateId,
    extension,
    presets,
    presetId,
    keep,
    setKeep,
    stem,
    description,
    setManual: (text: string) => {
      setManual(text);
      setChanged(false);
    },
    setDescription: (text: string) => {
      setDescription(text);
      setChanged(false);
    },
    select: (id: string) => {
      select(id);
      if (!id) {
        setKeep(false);
        setManual(undefined);
      }
      setChanged(false);
      refresh((n) => n + 1);
    },
    reload: () => refresh((n) => n + 1),
    recheck: (error: unknown) => {
      if (String(error).includes('naming ')) setChanged(true);
      refresh((n) => n + 1);
    },
    suggested: !presetId && manual === undefined && displayName !== filename.normalize('NFC'),
    changed,
    error: current?.error,
    value,
    blocked: active && !value,
  };
}
