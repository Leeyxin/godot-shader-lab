import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { shaderMode, colorHex, hexColor } from '../web/utils.js';

test('routing ignores commented shader declarations without changing the submitted source', () => {
  const code = '// shader_type particles;\n/* shader_type sky; */\nshader_type spatial;\nvoid fragment() {}';
  assert.equal(shaderMode(code), 'spatial');
  assert.equal(shaderMode('/* shader_type spatial; */\nvoid fragment(){}'), null);
});

test('HDR colors safely map to HTML color inputs and round trip ordinary colors', () => {
  assert.equal(colorHex([-1, 2, .5]), '#00ff80');
  assert.equal(colorHex(hexColor('#39a7ef')), '#39a7ef');
});

test('built runtime is real WebAssembly and fits the static asset limit', async () => {
  const gzip = await readFile(new URL('../dist/runtime/godot.wasm.gz', import.meta.url));
  assert.ok(gzip.length < 25 * 1024 * 1024);
  const wasm = gunzipSync(gzip);
  assert.deepEqual([...wasm.subarray(0, 8)], [0, 97, 115, 109, 1, 0, 0, 0]);
  assert.ok(wasm.length > 10 * 1024 * 1024);
  const pck = await readFile(new URL('../dist/runtime/godot.pck', import.meta.url));
  assert.equal(pck.subarray(0, 4).toString(), 'GDPC');
  const loader = await readFile(new URL('../dist/runtime/godot.js', import.meta.url), 'utf8');
  assert.ok(loader.includes('godotAssetFetch('));
  assert.equal(/\bfetch\(/.test(loader), false);
  for (const asset of ['index.html', 'app.js', 'style.css']) assert.ok((await stat(new URL(`../dist/${asset}`, import.meta.url))).size > 0);
});
