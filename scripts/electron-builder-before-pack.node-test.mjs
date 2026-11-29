import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('electron-builder beforePack module exports a callable hook', async () => {
  const file = path.resolve('scripts/electron-builder-before-pack.mjs');
  const loaded = await import(pathToFileURL(file).href);
  // Matches app-builder-lib resolveFunction(name='beforePack'): named export, else default, else module.
  const named = loaded.beforePack;
  const resolved = named == null ? loaded.default || loaded : named;
  assert.equal(typeof resolved, 'function', 'beforePack must resolve to a function for electron-builder');
  assert.equal(typeof loaded.default, 'function');
  assert.equal(loaded.default, loaded.beforePack);
});
