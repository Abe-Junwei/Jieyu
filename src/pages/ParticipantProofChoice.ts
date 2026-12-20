import { proofDurationMs } from '../desktop/proofDuration';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  type AssetCandidateView,
  type ParticipantEvidence,
  type ParticipantDetail,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { assetPreviewDuration } from '../desktop/mediaQualification';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import { parseTimecode } from './desktopTranscriptionEdge';

export type Original = ParticipantDetail['assets'][number];
export type ProofContext = { host: DesktopReadHost; sessionId: string };

export function stamp(value: number | null | undefined) {
  return value == null ? '' : formatPlaybackTime(value / 1000);
}

export function discardProof(
  desktopCall: DesktopReadHost['desktopCall'],
  sessionId: string,
  candidateId: string,
) {
  void createDesktopClient({ desktopCall })
    .cancelAssetImport(sessionId, candidateId)
    .catch(() => {
      // The session may already be closed. Its owner also discards staged files.
    });
}

// Candidate metadata stays in memory and never becomes part of participant data.
// An applied file belongs to the draft until removed, replaced or consumed on save.
export function useProofFiles(context: ProofContext, evidence: ParticipantEvidence[]) {
  const {
    host: { desktopCall },
    sessionId,
  } = context;
  const [files, setFiles] = useState(new Map<string, AssetCandidateView>());
  const held = useRef(new Set<string>());
  useLayoutEffect(() => {
    const pending = held.current;
    return () => {
      for (const id of pending) discardProof(desktopCall, sessionId, id);
      pending.clear();
    };
  }, [desktopCall, sessionId]);
  useLayoutEffect(() => {
    const active = new Set(evidence.map((entry) => entry.local?.candidateId));
    for (const id of held.current) {
      if (active.has(id)) continue;
      discardProof(desktopCall, sessionId, id);
      held.current.delete(id);
      setFiles((prior) => {
        const next = new Map(prior);
        next.delete(id);
        return next;
      });
    }
  }, [evidence, desktopCall, sessionId]);
  function retain(file: AssetCandidateView) {
    held.current.add(file.candidateId);
    setFiles((prior) => new Map(prior).set(file.candidateId, file));
  }
  return { files, retain };
}

// The shared asset picker reports all matches. Losing the last usable match
// must never turn an existing original into a new import.
export function proofCandidate(
  file: AssetCandidateView,
  assets: Original[],
  linked: ParticipantEvidence[],
): AssetCandidateView {
  const unavailable = new Set(file.unavailableProofIds);
  const eligible = new Set(
    assets.filter((item) => item.sha256 === file.sha256).map((item) => item.id),
  );
  const ready = file.duplicates.filter(
    (row) => row.deleted_at == null && eligible.has(row.id) && !unavailable.has(row.id),
  );
  if (!ready.length && (file.duplicates.length || unavailable.size || file.unavailableOriginal))
    return { ...file, duplicates: [], unavailableOriginal: true };
  const remaining = ready.filter((row) => !linked.some((item) => item.assetId === row.id));
  // Keep one linked match solely for the already-linked explanation.
  return { ...file, duplicates: remaining.length ? remaining : ready.slice(0, 1) };
}

export function initialChoice(file?: AssetCandidateView, current?: ParticipantEvidence) {
  const local = current?.local;
  return {
    file,
    id: current?.assetId ?? (file?.duplicates.length === 1 ? file.duplicates[0]!.id : ''),
    displayName: local?.kind === 'new' ? local.displayName : (file?.filename ?? ''),
    source: local?.kind === 'new' ? local.sourceText : null,
    reused: local?.kind === 'reuse',
    start: stamp(current?.startMs),
    end: stamp(current?.endMs),
    confirmed: false,
  };
}
export type Choice = ReturnType<typeof initialChoice>;

export function durationOf(file: AssetCandidateView) {
  const duration = assetPreviewDuration(file);
  return duration === undefined ? null : proofDurationMs(duration);
}

export function proofChoice(
  choice: Choice,
  assets: Original[],
  current: ParticipantEvidence | undefined,
) {
  const { file, id, displayName, source, reused, start, end, confirmed } = choice;
  const asset = assets.find((item) => item.id === id);
  const duplicate = file?.duplicates.find((item) => item.id === id);
  const unavailable = !!file?.unavailableOriginal && !file.duplicates.length;
  const fresh = file && !unavailable && !file.duplicates.length;
  const duration = fresh ? durationOf(file) : asset?.durationMs;
  const startMs = parseTimecode(start);
  const endMs = parseTimecode(end);
  const invalid =
    !!(start || end) &&
    (startMs === null ||
      endMs === null ||
      endMs <= startMs ||
      duration == null ||
      endMs > duration);
  const confirm = !!file || !!current?.local || id !== current?.assetId;
  let entry: ParticipantEvidence | undefined;
  if (fresh && displayName.trim()) {
    const { candidateId, sha256 } = file;
    entry = {
      assetId: candidateId,
      sha256,
      startMs,
      endMs,
      local: {
        kind: 'new',
        candidateId,
        displayName: displayName.trim(),
        sourceText: source?.trim() || null,
      },
    };
  } else if (asset && !file) {
    entry = { assetId: id, sha256: asset.sha256, startMs, endMs };
  } else if (file && duplicate && reused && asset?.sha256 === file.sha256) {
    entry = {
      assetId: id,
      sha256: file.sha256,
      startMs,
      endMs,
      local: {
        kind: 'reuse',
        candidateId: file.candidateId,
        assetExpectedRevision: duplicate.metadata_revision,
      },
    };
  }
  return {
    duration,
    invalid,
    confirm,
    asset,
    fresh,
    unavailable,
    entry: invalid || (confirm && !confirmed) ? undefined : entry,
  };
}
