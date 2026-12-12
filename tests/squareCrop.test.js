const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const moduleUnderTest = { exports: {} };
const source = fs.readFileSync('src/app/agencies/agent/squareCrop.ts', 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
new Function('exports', compiled)(moduleUnderTest.exports);
const { squareCropBounds } = moduleUnderTest.exports;

test('landscape and portrait crops are centered squares without stretching', () => {
  assert.deepEqual(squareCropBounds(1200, 800, 1, .5, .5), { left: 200, top: 0, size: 800 });
  assert.deepEqual(squareCropBounds(800, 1200, 1, .5, .5), { left: 0, top: 200, size: 800 });
});
test('zoom and dragging stay inside the source image at all edges', () => {
  for (const [width, height] of [[1200, 800], [800, 1200], [640, 640]]) {
    for (const zoom of [1, 2, 4]) for (const x of [-1, 0, .5, 1, 2]) for (const y of [-1, 0, .5, 1, 2]) {
      const crop = squareCropBounds(width, height, zoom, x, y);
      assert.ok(crop.left >= 0 && crop.top >= 0);
      assert.ok(crop.left + crop.size <= width && crop.top + crop.size <= height);
      assert.equal(crop.size, Math.min(width, height) / zoom);
    }
  }
});
test('broken dimensions and invalid zoom do not produce a crop', () => {
  for (const values of [[0, 800, 1, .5, .5], [800, -1, 1, .5, .5], [800, 800, .5, .5, .5], [800, 800, 1, NaN, .5]]) assert.throws(() => squareCropBounds(...values));
});
