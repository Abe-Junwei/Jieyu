import { createReadStream, type ReadStream } from 'node:fs';
import type { ChildProcess, PromiseWithChild } from 'node:child_process';

let playback = new AbortController();
const streams = new Set<ReadStream>();
const decoders = new Map<ChildProcess, Promise<void>>();

export function watchMediaCommand<T>(job: PromiseWithChild<T>) {
  watchDecoder(job.child);
  return job;
}

// Abort and the command's rejected promise can both precede process exit.
// Keep the handle until Node confirms that the child and all stdio are closed.
export function watchDecoder(child: ChildProcess | undefined) {
  if (!child) return;
  const closed = new Promise<void>((resolve) => {
    child.once('close', () => {
      decoders.delete(child);
      resolve();
    });
  });
  decoders.set(child, closed);
}

async function stopDecoder(child: ChildProcess, closed: Promise<void>) {
  // A paused VAD consumer may never request another chunk.
  child.stdout?.destroy();
  child.stderr?.destroy();
  const running = () => child.exitCode === null && child.signalCode === null;
  if (running() && !child.killed) child.kill();
  let force: NodeJS.Timeout | undefined;
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      closed,
      new Promise<never>((_, reject) => {
        force = setTimeout(() => {
          if (!running()) return;
          try {
            child.kill('SIGKILL');
          } catch (error) {
            reject(error);
          }
        }, 500);
        timeout = setTimeout(() => reject(Error('media decoder did not close')), 4000);
      }),
    ]);
  } finally {
    clearTimeout(force);
    clearTimeout(timeout);
  }
}

export function mediaSignal(request: AbortSignal) {
  return AbortSignal.any([request, playback.signal]);
}

export function mediaRangeStream(file: string, start: number, end: number) {
  const stream = createReadStream(file, { start, end });
  streams.add(stream);
  stream.once('close', () => streams.delete(stream));
  return stream;
}

export async function stopProjectMedia() {
  playback.abort();
  playback = new AbortController();
  await Promise.all([
    ...Array.from(decoders, ([child, closed]) => stopDecoder(child, closed)),
    ...Array.from(
      streams,
      (stream) =>
        new Promise<void>((done) => {
          stream.once('close', done);
          stream.destroy();
        }),
    ),
  ]);
}
