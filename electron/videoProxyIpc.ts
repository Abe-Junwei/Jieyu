import { projectTask } from './projectClose';
import { createProresRawProxy, nativeTimeline, proresRawHelper } from './proresRaw';
import { vendorRawKind, vendorRawTimeline } from './vendorRaw';
import { registerVideoExchangeIpc } from './videoExchangeIpc';
import {
  markerOf,
  proxyIsSelected,
  readManifest,
  targetOf,
} from '../src/db/desktop/videoProxyFiles';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import type { DesktopVideoProxyState } from '../src/desktop/videoProxyTypes';
import {
  assetFileStamp,
  hashAssetFile,
  managedAssetPath,
  publishManagedBytes,
  stageManagedAsset,
} from '../src/db/desktop/projectAssetFiles';
import { resolveDesktopFfprobe } from './desktopFfmpeg';
import { probeSilentVideo } from './silentVideoProbe';
import {
  originalProblem,
  restoreVideoOriginal,
  sourceFor,
  verifiedProxyPlayback,
  type Source,
} from './videoProxyPlayback';
import {
  convertProxy,
  proxyStreamInfo,
  proxyTimeline,
  sameProxyAudio,
  sameVideoTimeline,
} from './videoProxyTimeline';

type Job = { controller: AbortController; progress: number };
const unavailable = { kind: 'unavailable' } as const;

export function registerVideoProxyIpc(
  ffmpeg: string | null,
  trusted: (event: IpcMainInvokeEvent) => boolean,
  nativeHelper: string | null = null,
) {
  const ffprobe = resolveDesktopFfprobe(ffmpeg);
  const helper = proresRawHelper(nativeHelper);
  const jobs = new Map<string, Job>();
  registerVideoExchangeIpc(ffmpeg !== null, trusted);
  ipcMain.handle(
    'desktop:video-proxy',
    projectTask(
      async (
        event: IpcMainInvokeEvent,
        session: unknown,
        manuscriptId: unknown,
        action: unknown,
      ): Promise<DesktopVideoProxyState> => {
        if (
          !trusted(event) ||
          typeof session !== 'string' ||
          typeof manuscriptId !== 'string' ||
          typeof action !== 'string' ||
          !['status', 'generate', 'cancel', 'activate', 'locate', 'remove'].includes(action)
        )
          throw new Error('invalid video proxy request');
        const key = JSON.stringify([session, manuscriptId]);
        const existing = jobs.get(key);
        if (action === 'cancel') existing?.controller.abort();
        let source: Source;
        try {
          source = sourceFor(session, manuscriptId);
        } catch {
          return unavailable;
        }
        const filename = source.media.filename;
        if (action === 'cancel') return { kind: 'idle', filename };
        if (existing) return { kind: 'working', filename, progress: existing.progress };
        let manifest = readManifest(source);
        if (manifest && action === 'generate' && ffmpeg && ffprobe) {
          const problem = await originalProblem(source, manifest);
          const verified = await verifiedProxyPlayback(
            session,
            manuscriptId,
            source,
            manifest,
            problem,
            true,
          );
          const working = jobs.get(key);
          if (working) return { kind: 'working', filename, progress: working.progress };
          const current = sourceFor(session, manuscriptId);
          if (current.prefix !== source.prefix || readManifest(current)?.digest !== manifest.digest)
            return unavailable;
          if (!problem && !verified) {
            rmSync(managedAssetPath(current.folder, markerOf(current)), { force: true });
            rmSync(managedAssetPath(current.folder, current.prefix + '.json'), { force: true });
            manifest = null;
          }
        }
        if (manifest) {
          const file = managedAssetPath(source.folder, targetOf(source, manifest.digest));
          const selected = proxyIsSelected(source, manifest);
          let problem = await originalProblem(source, manifest);
          let locateFailed = false;
          if (action === 'locate' && problem) {
            const window = BrowserWindow.fromWebContents(event.sender);
            if (!window) return unavailable;
            const picked = await dialog.showOpenDialog(window, { properties: ['openFile'] });
            const chosen = picked.filePaths[0];
            if (!picked.canceled && chosen) {
              try {
                await restoreVideoOriginal(session, manuscriptId, source, chosen);
              } catch {
                locateFailed = true;
              }
              problem = await originalProblem(source, manifest);
            }
          }
          if (!existsSync(file)) return { kind: 'failed', filename };
          if (action === 'remove' && !problem && ffmpeg && ffprobe) {
            const job = { controller: new AbortController(), progress: 0 };
            jobs.set(key, job);
            try {
              const stamp = assetFileStamp(source.source);
              const failure = await originalProblem(source, manifest);
              const current = sourceFor(session, manuscriptId);
              if (
                !failure &&
                current.prefix === source.prefix &&
                readManifest(current)?.digest === manifest.digest &&
                assetFileStamp(current.source) === stamp
              ) {
                await shell.trashItem(file);
                rmSync(managedAssetPath(current.folder, markerOf(current)), { force: true });
                rmSync(managedAssetPath(current.folder, current.prefix + '.json'), { force: true });
                return { kind: 'idle', filename };
              }
              problem = failure ?? (await originalProblem(source, manifest));
            } finally {
              jobs.delete(key);
            }
          }
          if (selected || problem || action === 'activate') {
            const active = await verifiedProxyPlayback(
              session,
              manuscriptId,
              source,
              manifest,
              problem,
              ffmpeg !== null,
            );
            if (!active) return { kind: 'failed', filename };
            if (!selected && !problem && action === 'activate')
              publishManagedBytes(source.folder, markerOf(source), Buffer.from(manifest.digest));
            return {
              ...active,
              canRemove: !problem && !!ffmpeg && !!ffprobe,
              ...(locateFailed ? { locateFailed } : {}),
            };
          }
          return { kind: 'ready', filename, canRemove: !!ffmpeg && !!ffprobe };
        }
        if (!ffmpeg || !ffprobe) return unavailable;
        if (action !== 'generate') {
          try {
            const signal = AbortSignal.timeout(15_000);
            if (helper && vendorRawKind(source.source)) {
              await vendorRawTimeline('probe', source.source, '', signal);
              return { kind: 'idle', filename };
            }
            const facts = await proxyStreamInfo(ffprobe, source.source, signal, helper !== null);
            if (facts.video.codec_name === 'prores_raw') {
              await nativeTimeline(helper!, 'probe', source.source, '', signal);
            } else {
              const routes = facts.routes;
              if (!routes.remux && !routes.transcode) return unavailable;
            }
            return { kind: 'idle', filename };
          } catch {
            return unavailable;
          }
        }

        const job = { controller: new AbortController(), progress: 0 };
        jobs.set(key, job);
        const signal = job.controller.signal;
        const stop = () => job.controller.abort();
        event.sender.once('destroyed', stop);
        let scratch: string | undefined;
        try {
          scratch = mkdtempSync(path.join(tmpdir(), 'jieyu-video-proxy-'));
          const file = path.join(scratch, 'candidate.mp4');
          const stamp = assetFileStamp(source.source);
          if ((await hashAssetFile(source.source)) !== source.media.sha256)
            throw new Error('source changed');
          const vendor = helper && vendorRawKind(source.source);
          const facts = vendor
            ? null
            : await proxyStreamInfo(ffprobe, source.source, signal, helper !== null);
          const routes = facts && facts.video.codec_name !== 'prores_raw' ? facts.routes : null;
          if (routes && !routes.remux && !routes.transcode) return unavailable;
          const original = !routes ? null : await proxyTimeline(ffprobe, source.source, signal);
          const copyAudio = facts?.audio.every((track) => track.codec_name === 'aac') ?? false;
          const sound = copyAudio
            ? ['-c:a', 'copy']
            : ['-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac'];
          const attempts: string[][] = [];
          if (routes?.remux) attempts.push(['-c:v', 'copy', ...sound]);
          if (routes?.transcode) {
            attempts.push([
              '-c:v',
              'h264_videotoolbox',
              '-vf',
              "scale=w='min(iw,1920)':h='min(ih,1080)':force_original_aspect_ratio=decrease:force_divisible_by=2",
              '-pix_fmt',
              'nv12',
              '-b:v',
              '4M',
              '-fps_mode',
              'passthrough',
              '-enc_time_base:v',
              'demux',
              ...sound,
            ]);
          }
          const create = original
            ? attempts.map(
                (codecs) => () =>
                  validateCandidate({
                    ffmpeg,
                    ffprobe,
                    source,
                    file,
                    codecs,
                    signal,
                    original,
                    copyAudio,
                    job,
                  }),
              )
            : [
                () =>
                  createProresRawProxy({
                    helper: helper!,
                    ffmpeg,
                    ffprobe,
                    source: source.source,
                    file,
                    scratch: scratch!,
                    signal,
                    progress: (value) => {
                      job.progress = value;
                    },
                    ...(vendor
                      ? {
                          prepare: (folder: string) =>
                            vendorRawTimeline('prepare', source.source, folder, signal),
                        }
                      : {}),
                  }),
              ];
          for (const candidate of create) {
            const duration = await candidate().catch(() => null);
            signal.throwIfAborted();
            if (duration === null) continue;
            const preview = await probeSilentVideo(event.sender, session, file, signal);
            if (
              preview.status !== 'ready-video-only' ||
              Math.abs(
                preview.durationSec - (source.videoOnly ? source.media.duration : duration),
              ) > 0.002
            )
              continue;
            const digest = await hashAssetFile(file);
            const staged = await stageManagedAsset(
              source.folder,
              targetOf(source, digest),
              file,
              digest,
            );
            try {
              signal.throwIfAborted();
              const current = sourceFor(session, manuscriptId);
              if (current.prefix !== source.prefix || assetFileStamp(current.source) !== stamp)
                throw new Error('source changed');
              staged.publish();
              publishManagedBytes(
                source.folder,
                source.prefix + '.json',
                Buffer.from(JSON.stringify({ digest, duration: preview.durationSec })),
              );
              return { kind: 'ready', filename, canRemove: true };
            } finally {
              staged.discard();
            }
          }
          return { kind: 'failed', filename };
        } catch {
          return { kind: signal.aborted ? 'idle' : 'failed', filename };
        } finally {
          if (scratch !== undefined) rmSync(scratch, { recursive: true, force: true });
          jobs.delete(key);
          event.sender.removeListener('destroyed', stop);
        }
      },
    ),
  );
}

async function validateCandidate(input: {
  ffmpeg: string;
  ffprobe: string;
  source: Source;
  file: string;
  codecs: string[];
  signal: AbortSignal;
  original: Awaited<ReturnType<typeof proxyTimeline>>;
  copyAudio: boolean;
  job: Job;
}): Promise<number | null> {
  const { ffmpeg, ffprobe, source, file, codecs, signal, original, copyAudio, job } = input;
  await convertProxy(ffmpeg, source.source, file, codecs, signal, (seconds) => {
    job.progress = Math.max(job.progress, Math.min(0.9, (seconds / original.end) * 0.9));
  });
  const candidate = await proxyTimeline(ffprobe, file, signal);
  if (
    !sameVideoTimeline(original, candidate) ||
    !(await sameProxyAudio(ffmpeg, source.source, file, original, copyAudio, signal))
  )
    return null;
  return original.duration;
}
