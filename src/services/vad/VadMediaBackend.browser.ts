/**
 * VadMediaBackend.browser — 浏览器端 VAD 媒体加载后端
 * Browser VAD media loading backend.
 *
 * 策略：fetch → arrayBuffer → decodeAudioData → 全量 PCM → Silero/能量 VAD
 * Strategy: fetch → arrayBuffer → decodeAudioData → full PCM → Silero/energy VAD
 *
 * Bound encoded bytes and require current playback duration for desktop recordings.
 */

import {
  desktopPeakOverviewUrl,
  DESKTOP_PCM_DURATION_TOLERANCE_SEC,
  DESKTOP_PCM_SAMPLE_RATE,
  DESKTOP_PEAK_MAX_DURATION_SEC,
} from '../../utils/desktopWaveform';
import { createLogger } from '../../observability/logger';
import { VAD_AUTO_WARM_MAX_BYTES } from './VadMediaCacheService';
import { WhisperXVadService } from './WhisperXVadService';
import {
  DESKTOP_VAD_MAX_DURATION_SEC,
  registerVadMediaBackend,
  VadMediaDurationError,
} from './VadMediaBackend';
import type {
  VadMediaBackend,
  VadMediaBackendResult,
  VadMediaBackendRunOptions,
  VadMediaRef,
} from './VadMediaBackend';

const log = createLogger('VadMediaBackend.browser');

function desktopDurationProblem(
  durationSec: number | undefined,
): VadMediaDurationError['reason'] | null {
  if (durationSec === undefined || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 'unavailable';
  }
  return durationSec > DESKTOP_VAD_MAX_DURATION_SEC ? 'over-limit' : null;
}

function isDesktopRecording(ref: VadMediaRef): boolean {
  return ref.mediaUrl.startsWith('jieyu-media:');
}

async function detectDesktopPcm(
  runtime: WhisperXVadService,
  url: URL,
  durationSec: number,
  signal?: AbortSignal,
): Promise<VadMediaBackendResult> {
  await runtime.init();
  signal?.throwIfAborted();
  const session = runtime.startStreamingDetection(
    DESKTOP_PCM_SAMPLE_RATE,
    signal ? { signal } : {},
  );
  url.searchParams.set('vad-pcm', '1');
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetch(url, signal ? { signal } : {});
    reader = response.body?.getReader();
    if (!response.ok || !reader) throw new Error('Desktop VAD PCM unavailable');
    let totalBytes = 0;
    let carry: number | undefined;
    const expectedBytes = Math.round(durationSec * DESKTOP_PCM_SAMPLE_RATE) * 2;
    const tolerance = DESKTOP_PCM_DURATION_TOLERANCE_SEC * DESKTOP_PCM_SAMPLE_RATE * 2;
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      if (value.length === 0) continue;
      totalBytes += value.length;
      if (totalBytes > expectedBytes + tolerance) throw new Error('Desktop VAD PCM is too long');
      const view = new DataView(value.buffer, value.byteOffset, value.byteLength);
      const pcm = new Float32Array(Math.floor((value.length + Number(carry !== undefined)) / 2));
      let offset = 0;
      let index = 0;
      if (carry !== undefined) {
        const sample = (value[0]! << 8) | carry;
        pcm[index++] = (sample >= 32768 ? sample - 65536 : sample) / 32768;
        offset = 1;
      }
      for (; offset + 1 < value.length; offset += 2) {
        pcm[index++] = view.getInt16(offset, true) / 32768;
      }
      carry = value[offset];
      if (pcm.length > 0) await session.sendChunk(pcm);
    }
    if (
      carry !== undefined ||
      totalBytes === 0 ||
      Math.abs(totalBytes - expectedBytes) > tolerance
    ) {
      throw new Error('Desktop VAD PCM is incomplete');
    }
    return {
      engine: 'silero',
      segments: await session.finish(),
      durationSec: totalBytes / 2 / DESKTOP_PCM_SAMPLE_RATE,
    };
  } finally {
    session.cancel();
    await reader?.cancel().catch(() => undefined);
    reader?.releaseLock();
  }
}

// ── AudioContext 工具 | AudioContext helpers ─────────────────────────────────

interface AudioContextLike {
  decodeAudioData: (audioData: ArrayBuffer) => Promise<AudioBuffer>;
  close?: () => Promise<void> | void;
}

function createBrowserAudioContext(): AudioContextLike {
  const AudioContextCtor =
    window.AudioContext ??
    (window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextCtor) {
    throw new Error('AudioContext unavailable');
  }
  return new AudioContextCtor();
}

async function closeAudioContext(audioContext: AudioContextLike | null): Promise<void> {
  if (!audioContext?.close) return;
  try {
    await audioContext.close();
  } catch (error) {
    log.warn('Failed to close AudioContext', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// ── 浏览器后端实现 | Browser backend implementation ─────────────────────────

class BrowserVadMediaBackend implements VadMediaBackend {
  private vadRuntime: WhisperXVadService | null = null;

  canProcess(ref: VadMediaRef): boolean {
    // 已知字节大小时用前置门控 | Pre-gate when byte size is known
    if (ref.byteSize !== undefined && ref.byteSize > VAD_AUTO_WARM_MAX_BYTES) {
      return false;
    }
    return !isDesktopRecording(ref) || desktopDurationProblem(ref.durationSec) === null;
  }

  async run(ref: VadMediaRef, options?: VadMediaBackendRunOptions): Promise<VadMediaBackendResult> {
    options?.signal?.throwIfAborted();
    const desktop = isDesktopRecording(ref);
    if (desktop) {
      const { durationSec } = ref;
      const problem = desktopDurationProblem(durationSec);
      if (
        problem === 'over-limit' &&
        durationSec !== undefined &&
        durationSec <= DESKTOP_PEAK_MAX_DURATION_SEC
      ) {
        const url = desktopPeakOverviewUrl(ref.mediaUrl);
        if (url && options?.desktopContinuous) {
          this.vadRuntime ??= new WhisperXVadService();
          return detectDesktopPcm(this.vadRuntime, url, durationSec, options.signal);
        }
      }
      if (problem !== null) throw new VadMediaDurationError(problem);
    }
    if (ref.byteSize !== undefined && ref.byteSize > VAD_AUTO_WARM_MAX_BYTES) {
      throw new VadMediaTooLargeError(ref.mediaId, ref.byteSize);
    }
    let audioContext: AudioContextLike | null = null;
    // 复用已有实例，避免每次 run 都创建/销毁 Worker | Reuse existing instance to avoid Worker churn per run
    if (!this.vadRuntime) {
      this.vadRuntime = new WhisperXVadService();
    }
    const vadRuntime = this.vadRuntime;
    try {
      // 初始化 VAD 运行时（幂等）| Initialize VAD runtime (idempotent)
      try {
        await vadRuntime.init();
      } catch (error) {
        log.warn('VAD runtime init failed, continuing with fallback engine', {
          mediaId: ref.mediaId,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      // 获取音频数据 | Fetch audio data
      const response = await fetch(ref.mediaUrl, {
        ...(options?.signal !== undefined && { signal: options.signal }),
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch media for VAD: ${response.status}`);
      }

      // Content-Length 门控 | Content-Length gate
      const contentLength = Number(response.headers?.get('content-length') ?? 0);
      if (contentLength > VAD_AUTO_WARM_MAX_BYTES) {
        throw new VadMediaTooLargeError(ref.mediaId, contentLength);
      }

      const audioData = await response.arrayBuffer();
      // blob URL 的 Content-Length 可能为 0，用实际大小兜底 | Blob URLs may have Content-Length 0, fallback to actual size
      if (audioData.byteLength > VAD_AUTO_WARM_MAX_BYTES) {
        throw new VadMediaTooLargeError(ref.mediaId, audioData.byteLength);
      }

      // 解码 + VAD 推理 | Decode + VAD inference
      audioContext = createBrowserAudioContext();
      const audioBuffer = await audioContext.decodeAudioData(audioData);
      options?.signal?.throwIfAborted();
      if (desktop) {
        const problem = desktopDurationProblem(audioBuffer.duration);
        if (problem !== null) throw new VadMediaDurationError(problem);
      }
      // 引擎标签取自本次检测的真实结果（写入 provenance）| Engine label comes from this call's real result (flows into provenance)
      const detection = await vadRuntime.detectSpeechSegmentsWithEngine(audioBuffer, {
        ...(options?.signal !== undefined && { signal: options.signal }),
        ...(options?.onProgress !== undefined && {
          onProgress: (progress: import('./WhisperXVadService').WhisperXVadProgress) => {
            options.onProgress!({
              // 进度事件只来自 Silero Worker | Progress events only come from the Silero worker
              engine: 'silero',
              processedFrames: progress.processedFrames,
              totalFrames: progress.totalFrames,
              ratio: progress.ratio,
            });
          },
        }),
      });

      return {
        engine: detection.engine,
        segments: detection.segments,
        durationSec: audioBuffer.duration,
      };
    } finally {
      await closeAudioContext(audioContext);
      // 不销毁 vadRuntime：复用 Worker 实例 | Don't dispose vadRuntime: reuse Worker instance
    }
  }

  dispose(): void {
    this.vadRuntime?.dispose();
    this.vadRuntime = null;
  }
}

/**
 * 媒体文件过大，浏览器端无法安全处理。
 * Media file too large for safe browser-side processing.
 */
class VadMediaTooLargeError extends Error {
  readonly mediaId: string;
  readonly byteSize: number;

  constructor(mediaId: string, byteSize: number) {
    super(`Media ${mediaId} is too large for browser VAD (${byteSize} bytes)`);
    this.name = 'VadMediaTooLargeError';
    this.mediaId = mediaId;
    this.byteSize = byteSize;
  }
}

// ── 自动注册 | Auto-register ────────────────────────────────────────────────
registerVadMediaBackend(new BrowserVadMediaBackend());
