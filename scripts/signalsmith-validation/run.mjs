// Isolated experiment; does not install Signalsmith or change the product audio graph.
// node scripts/signalsmith-validation/run.mjs --module /path/SignalsmithStretch.mjs --out /tmp/probe
// --prepare stages the probe in dist before packaging. --executable runs that packaged product.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { _electron } from 'playwright';
import { DESKTOP_CSP } from '../../src/desktop/skeleton/desktopCsp.ts';

const { values } = parseArgs({ options: {
  module: { type: 'string' }, out: { type: 'string' }, prepare: { type: 'boolean' },
  executable: { type: 'string' }, speech: { type: 'string' }, video: { type: 'string' },
  cases: { type: 'string' },
} });
assert.ok(values.module && values.out, '--module and --out are required');
const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const out = path.resolve(values.out);
const assets = values.prepare ? path.join(root, 'dist/signalsmith-probe') : path.join(out, 'assets');
mkdirSync(assets, { recursive: true });
mkdirSync(out, { recursive: true });
for (const name of ['renderer.mjs', 'capture.mjs']) {
  copyFileSync(new URL(name, import.meta.url), path.join(assets, name));
}
copyFileSync(values.module, path.join(assets, 'stretch.mjs'));
copyFileSync(values.speech ?? path.join(root, '.tmp/signalsmith-validation/speech.wav'), path.join(assets, 'speech.wav'));
copyFileSync(values.video ?? path.join(root, '.tmp/signalsmith-validation/sync.mp4'), path.join(assets, 'sync.mp4'));
writeFileSync(path.join(assets, 'index.html'), '<!doctype html><title>Signalsmith validation</title><body></body>');

function wav(samples, sampleRate = 48000) {
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sampleRate, 24); bytes.writeUInt32LE(sampleRate * 2, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  samples.forEach((value, i) => bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * 2));
  return bytes;
}
const pulse = Array.from({ length: 96000 }, (_, i) => i >= 24000 && i < 24960
  ? 0.8 * Math.sin(2 * Math.PI * 1000 * i / 48000) : 0);
writeFileSync(path.join(assets, 'pulse.wav'), wav(pulse));
if (values.prepare) {
  console.log(`Prepared package-only probe assets in ${assets}; remove them before a release build.`);
  process.exit(0);
}

const server = createServer((request, response) => {
  const filename = path.basename(new URL(request.url, 'http://localhost').pathname);
  response.setHeader('Content-Security-Policy', DESKTOP_CSP);
  response.setHeader('Content-Type', filename.endsWith('.mjs') ? 'text/javascript'
    : filename.endsWith('.wav') ? 'audio/wav' : filename.endsWith('.mp4') ? 'video/mp4' : 'text/html');
  try { response.end(readFileSync(path.join(assets, filename))); }
  catch { response.statusCode = 404; response.end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const main = path.join(out, 'main.cjs');
writeFileSync(main, `const {app,BrowserWindow}=require('electron');
app.setPath('userData', ${JSON.stringify(path.join(out, 'profile'))});
if(process.platform==='darwin')app.setActivationPolicy('accessory');
app.whenReady().then(()=>new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}}).loadURL(${JSON.stringify(base + '/index.html')}));`);
let app;
const results = [];
const errors = [];
const chromiumArgs = ['--autoplay-policy=no-user-gesture-required', '--disable-background-media-suspend'];
try {
  app = await _electron.launch({
    ...(values.executable ? { executablePath: values.executable, args: chromiumArgs }
      : { args: [main, ...chromiumArgs] }),
    env: { ...process.env, JIEYU_DESKTOP_HIDE_WINDOW: '1', JIEYU_DESKTOP_USER_DATA: path.join(out, 'profile') },
    timeout: 60000,
  });
  const page = await app.firstWindow();
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') console.error(message.text()); });
  if (values.executable) {
    await page.waitForURL('jieyu-app://local/**');
    await page.waitForLoadState();
    await page.goto('jieyu-app://local/signalsmith-probe/index.html');
  }
  for (const name of ['renderer.mjs', 'capture.mjs']) {
    const served = await page.evaluate(async (name) => (await fetch('./' + name)).text(), name);
    assert.equal(served, readFileSync(new URL(name, import.meta.url), 'utf8'), `Stale probe asset: ${name}`);
  }
  const cases = values.cases ? JSON.parse(values.cases) : [
    ...[0.5, 0.75, 1, 1.5, 2].flatMap((rate) => ['native', 'live', 'buffer'].flatMap((mode) =>
      [false, true].map((speech) => ({ mode, rate, speech })))),
    ...['native', 'live', 'buffer'].flatMap((mode) => [0.5, 1.5].map((rate) => ({ mode, rate, loop: true }))),
    ...['native', 'live', 'buffer'].map((mode) => ({ mode, rate: 0.75, loop: true, speech: true })),
    ...['native', 'live'].flatMap((mode) => [0.75, 1.5].map((rate) => ({ mode, rate, video: true }))),
    { mode: 'live', rate: 1, fail: true },
    { mode: 'live', rate: 0.75, blockMs: 40 },
  ];
  for (const options of cases) {
    console.log('Starting', JSON.stringify(options));
    const window = options.video ? await app.browserWindow(page) : null;
    if (window) await window.evaluate((window) => window.showInactive());
    try {
      save(await page.evaluate(async (options) => (await import('./renderer.mjs')).measure(options), options));
    } finally {
      if (window) await window.evaluate((window) => window.hide());
    }
  }
  const report = { date: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    probeSha256: Object.fromEntries(['run.mjs', 'renderer.mjs', 'capture.mjs'].map((name) => [name,
      createHash('sha256').update(readFileSync(new URL(name, import.meta.url))).digest('hex')])),
    runtime: await app.evaluate(({ app }) => ({ electron: process.versions.electron, packaged: app.isPackaged })),
    moduleSha256: createHash('sha256').update(readFileSync(values.module)).digest('hex'),
    speechSha256: createHash('sha256').update(readFileSync(path.join(assets, 'speech.wav'))).digest('hex'),
    videoSha256: createHash('sha256').update(readFileSync(path.join(assets, 'sync.mp4'))).digest('hex'),
    csp: DESKTOP_CSP, chromiumArgs, errors, results };
  writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
  for (const result of results) {
    assert.ok(result.finite && result.rms > 0.001, `No valid audio: ${result.name}`);
    assert.equal(Boolean(result.initializationError), Boolean(result.fail), result.name);
    assert.equal(result.captureGaps.filter((gap) => gap.end > result.start && gap.start < result.stop).length,
      0, `PCM capture gaps during playback: ${result.name}`);
    if (result.loop && !result.speech) assert.ok(result.pulses.length >= 3, `Loop missing: ${result.name}`);
    if (result.loop && result.speech) {
      const wraps = result.mode === 'buffer'
        ? result.events.filter((event, i) => i > 0 && event.mediaTime < result.events[i - 1].mediaTime - 1).length
        : result.events.length;
      assert.ok(wraps >= 2, `Speech loop missing: ${result.name}`);
    }
    if (result.video) assert.ok(result.frames.some((frame) => frame.white), `Video marker missing: ${result.name}`);
    if (result.peakHz !== undefined) assert.ok(Math.abs(result.peakHz - 1000) <= 50,
      `Pitch drift: ${result.name}: ${result.peakHz} Hz`);
  }
  console.log(`Validated ${results.length} captures; report: ${path.join(out, 'report.json')}`);
} finally {
  if (app) await app.close();
  await new Promise((resolve) => server.close(resolve));
}

function save(result) {
  const { samples, ...summary } = result;
  const name = `${result.mode}-${result.rate ?? 1}-${result.speech ? 'speech' : result.video ? 'video' : 'pulse'}${result.loop ? '-loop' : ''}${result.fail ? '-fallback' : ''}${result.blockMs ? '-block' + result.blockMs : ''}`;
  writeFileSync(path.join(out, name + '.wav'), wav(samples));
  const pulses = [];
  let last = -Infinity;
  let energy = 0;
  let peak = 0;
  let tailEnergy = 0;
  let tailSamples = 0;
  let peakIndex = 0;
  for (let i = 0; i < samples.length; i++) {
    energy += samples[i] ** 2;
    if (Math.abs(samples[i]) > peak) { peak = Math.abs(samples[i]); peakIndex = i; }
    if (result.firstTime + i / result.sampleRate > result.stop + 0.02) {
      tailEnergy += samples[i] ** 2;
      tailSamples++;
    }
    if (Math.abs(samples[i]) > 0.1) {
      if (i - last > 4800) pulses.push(result.firstTime + i / result.sampleRate - result.start);
      last = i;
    }
  }
  const whiteFrame = result.frames.find((frame) => frame.white);
  let peakHz;
  if (!result.speech && !result.loop && !result.video) {
    let bestPower = -Infinity;
    const from = Math.max(0, peakIndex - 480);
    const to = Math.min(samples.length, peakIndex + 480);
    for (let hz = 400; hz <= 1600; hz += 5) {
      let real = 0;
      let imaginary = 0;
      for (let i = from; i < to; i++) {
        const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i - from) / (to - from - 1));
        const angle = 2 * Math.PI * hz * i / result.sampleRate;
        real += samples[i] * window * Math.cos(angle);
        imaginary += samples[i] * window * Math.sin(angle);
      }
      const power = real * real + imaginary * imaginary;
      if (power > bestPower) { bestPower = power; peakHz = hz; }
    }
  }
  results.push({ ...summary, name, finite: samples.every(Number.isFinite), peak,
    ...(peakHz === undefined ? {} : { peakHz }),
    tailAfterStopRms: Math.sqrt(tailEnergy / Math.max(1, tailSamples)),
    ...(whiteFrame && pulses.length ? { audioMinusWhiteFrameMs:
      (result.start + pulses[0] - whiteFrame.contextTime + (whiteFrame.mediaTime - 0.5) / (result.rate ?? 1)) * 1000 } : {}),
    rms: Math.sqrt(energy / samples.length), ...(result.speech ? {} : { pulses }) });
  console.log(JSON.stringify({ name, latency: result.latency, pulses: result.speech ? undefined : pulses }));
}
