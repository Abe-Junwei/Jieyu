import createStretch from './stretch.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deadline = (promise, ms = 10000) => Promise.race([
  promise,
  sleep(ms).then(() => { throw new Error('Audio operation timed out'); }),
]);

export async function measure(options) {
  const { mode, rate = 1, speech = false, loop = false, fail = false, video = false } = options;
  const loopStart = speech ? 0 : 0.45;
  const loopEnd = speech ? 3.2 : 0.65;
  const loopDuration = speech ? 3 * (loopEnd - loopStart) / rate + 0.2 : 1.4;
  const context = new AudioContext({ sampleRate: 48000 });
  let media;
  let mediaObjectUrl;
  let videoFrameCallback;
  try {
    await deadline(context.resume());
    await context.audioWorklet.addModule(new URL('./capture.mjs', import.meta.url));
    const capture = new AudioWorkletNode(context, 'validation-capture');
    capture.connect(context.destination);
    const chunks = [];
    capture.port.onmessage = ({ data }) => chunks.push(data);
    // Drive the graph silently and wait for audio time, not a wall-clock delay.
    const primer = context.createOscillator();
    const silent = context.createGain();
    silent.gain.value = 0;
    primer.connect(silent).connect(capture);
    primer.start();
    await deadline((async () => {
      while (context.currentTime < 0.05) await sleep(5);
    })());
    let stretch;
    let initializationError = null;
    if (mode !== 'native') {
      createStretch.moduleUrl = new URL(fail ? './missing.mjs' : './stretch.mjs', import.meta.url).href;
      try {
        stretch = await deadline(createStretch(context, {
          numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
        }));
        if (options.blockMs) await deadline(stretch.configure({ blockMs: options.blockMs }));
      } catch (error) {
        initializationError = String(error);
      }
    }
    const latency = stretch ? await deadline(stretch.latency()) : 0;
    const frames = [];
    const events = [];
    let start;
    let stop;
    let duration;
    let reportedTime = null;
    if (mode === 'buffer' && stretch) {
      let buffer;
      if (speech) {
        buffer = await context.decodeAudioData(await (await fetch('./speech.wav')).arrayBuffer());
      } else {
        buffer = context.createBuffer(1, 48000 * 2, 48000);
        const data = buffer.getChannelData(0);
        for (let i = 24000; i < 24960; i++) data[i] = 0.8 * Math.sin(2 * Math.PI * 1000 * i / 48000);
      }
      duration = buffer.duration;
      await deadline(stretch.addBuffers([buffer.getChannelData(0)]));
      stretch.connect(capture);
      if (loop) await deadline(stretch.setUpdateInterval(0.02, (inputTime) => {
        events.push({ contextTime: context.currentTime, mediaTime: inputTime });
      }));
      start = context.currentTime + latency + 0.1;
      await deadline(stretch.schedule({ active: true, output: start, input: loop ? loopStart : 0, rate,
        ...(loop ? { loopStart, loopEnd } : {}) }));
      const runSeconds = loop ? loopDuration : duration / rate;
      stop = start + runSeconds;
      await sleep(Math.max(0, stop - context.currentTime) * 1000);
      reportedTime = stretch.inputTime;
      await deadline(stretch.stop());
    } else {
      media = document.createElement(video ? 'video' : 'audio');
      media.preload = 'auto';
      const mediaBytes = await (await fetch(new URL(video ? './sync.mp4' : speech ? './speech.wav' : './pulse.wav', import.meta.url))).arrayBuffer();
      mediaObjectUrl = URL.createObjectURL(new Blob([mediaBytes], { type: video ? 'video/mp4' : 'audio/wav' }));
      media.src = mediaObjectUrl;
      document.body.append(media);
      await deadline(new Promise((resolve, reject) => {
        media.onloadedmetadata = resolve;
        media.onerror = () => reject(new Error('Media decode failed'));
      }));
      duration = media.duration;
      media.playbackRate = rate;
      media.preservesPitch = !stretch;
      const source = context.createMediaElementSource(media);
      if (stretch) {
        await deadline(stretch.start({ semitones: -12 * Math.log2(rate) }));
        source.connect(stretch).connect(capture);
      } else source.connect(capture);
      if (video) {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const graphics = canvas.getContext('2d', { willReadFrequently: true });
        const frame = (_now, info) => {
          graphics.drawImage(media, 0, 0, 1, 1);
          frames.push({ contextTime: context.currentTime, mediaTime: info.mediaTime,
            white: graphics.getImageData(0, 0, 1, 1).data[0] > 128 });
          videoFrameCallback = media.requestVideoFrameCallback(frame);
        };
        videoFrameCallback = media.requestVideoFrameCallback(frame);
      }
      if (loop) {
        media.currentTime = loopStart;
        await deadline(new Promise((resolve) => media.addEventListener('seeked', resolve, { once: true })));
        // Mirrors product's media-clock boundary policy, with a tighter polling interval.
      }
      await deadline(media.play());
      start = context.currentTime;
      if (loop) {
        const end = performance.now() + loopDuration * 1000;
        while (performance.now() < end) {
          if (!media.seeking && media.currentTime >= loopEnd) {
            events.push({ contextTime: context.currentTime, mediaTime: media.currentTime });
            media.currentTime = loopStart;
          }
          await sleep(4);
        }
      } else {
        try {
          await deadline(new Promise((resolve) => media.addEventListener('ended', resolve, { once: true })),
            (duration / rate + 5) * 1000);
        } catch (error) {
          throw new Error(`${error}: ${JSON.stringify({ currentTime: media.currentTime, duration,
            paused: media.paused, ended: media.ended, ready: media.readyState, error: media.error?.message })}`);
        }
      }
      stop = context.currentTime;
      media.pause();
      reportedTime = media.currentTime;
    }
    // Capture the delayed tail instead of clipping it at the media element's end.
    await sleep((latency + 0.15) * 1000);
    capture.disconnect();
    const firstTime = chunks[0]?.time ?? 0;
    const captureGaps = chunks.flatMap((chunk, i) => {
      const end = i > 0 ? chunks[i - 1].time + chunks[i - 1].samples.length / context.sampleRate : chunk.time;
      return chunk.time - end > 2 / context.sampleRate ? [{ start: end, end: chunk.time }] : [];
    });
    const last = chunks.at(-1);
    const length = last ? Math.round((last.time - firstTime) * context.sampleRate) + last.samples.length : 0;
    const samples = new Float32Array(length);
    for (const chunk of chunks) samples.set(chunk.samples, Math.round((chunk.time - firstTime) * context.sampleRate));
    return { ...options, sampleRate: context.sampleRate, latency, initializationError, start, stop,
      duration, reportedTime, firstTime, captureGaps, frames, events, samples: Array.from(samples) };
  } finally {
    media?.pause();
    if (videoFrameCallback !== undefined) media.cancelVideoFrameCallback(videoFrameCallback);
    media?.remove();
    if (mediaObjectUrl) URL.revokeObjectURL(mediaObjectUrl);
    await context.close();
  }
}
