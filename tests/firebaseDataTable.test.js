const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function mountRestoration() {
  const effects = [], refs = [], frames = new Map(), timers = new Map();
  let nextId = 1;
  const react = {
    useRef: value => { const ref = { current: value }; refs.push(ref); return ref; },
    useState: value => [value === true ? false : value, () => {}],
    useEffect: effect => effects.push(effect), useCallback: callback => callback,
    createElement: () => null, Children: { toArray: value => value },
  };
  const window = {
    requestAnimationFrame: callback => { const id = nextId++; frames.set(id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: callback => { const id = nextId++; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id),
  };
  const module = { exports: {} };
  const source = fs.readFileSync('src/components/FirebaseDataTable/FirebaseDataTable.tsx', 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, jsx: ts.JsxEmit.React, esModuleInterop: true,
  } }).outputText;
  vm.runInNewContext(compiled, {
    exports: module.exports, module, window, sessionStorage: { getItem: () => '{"scrollTop":140}' },
    require: name => name === 'react' ? react : name.endsWith('.css') ? {} : {},
  });
  module.exports.FirebaseDataTable({ headers: [], RowComponent: () => null });
  const container = { scrollTop: 0 };
  refs[1].current = container; refs[2].current = 'table-state';
  const cleanup = effects[effects.length - 1]();
  const runFrame = () => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(); };
  return { refs, container, cleanup, frames, timers, runFrame };
}

test('restores scroll when the original table is still mounted', () => {
  const h = mountRestoration(); h.runFrame(); h.runFrame();
  assert.equal(h.container.scrollTop, 140); h.cleanup();
});

test('live refresh may detach or replace the table before either deferred restore', () => {
  for (const replacement of [null, { scrollTop: 25 }]) {
    const h = mountRestoration(); h.runFrame(); h.refs[1].current = replacement;
    assert.doesNotThrow(() => h.runFrame());
    for (const callback of h.timers.values()) assert.doesNotThrow(callback);
    assert.equal(h.container.scrollTop, 0);
    if (replacement) assert.equal(replacement.scrollTop, 25);
    h.cleanup();
  }
});

test('unmount cancels both animation frames and the delayed restore', () => {
  const h = mountRestoration(); h.runFrame();
  const staleCallback = [...h.frames.values()][0];
  h.cleanup();
  assert.equal(h.frames.size, 0); assert.equal(h.timers.size, 0);
  staleCallback(); assert.equal(h.container.scrollTop, 0);
});
