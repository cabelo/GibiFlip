import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import GibiFlipWasm from '../build/gibiflip.js';
const bytes=read('build/gibiflip.wasm');
assert.ok(WebAssembly.validate(bytes));
// A cola web do Emscripten resolve window e document ao iniciar, antes do uso do DOM.
globalThis.document={currentScript:null};globalThis.window=globalThis;
const runtime=await GibiFlipWasm({wasmBinary:bytes,locateFile:n=>n});
for(const key of ['page','init','fit','upload','size','render','ease','drag','commit'])
  assert.equal(typeof runtime['_gf_'+key],'function',key);
assert.equal(runtime._gf_page(17,18,2,0),16);
assert.equal(runtime._gf_page(17,18,2,1),17);
assert.equal(runtime._gf_page(9,18,1,1),9);
assert.equal(runtime._gf_fit(390,640,.75,0),490);
assert.equal(runtime._gf_fit(1400,800,1.5,1),774);
assert.equal(runtime._gf_ease(.5,0),.5);
assert.equal(runtime._gf_commit(10,990,500,.01),0);
assert.equal(runtime._gf_commit(192,990,500,.22),1);
assert.equal(runtime._gf_drag(-90,1000,2),0);
assert.ok(Math.abs(runtime._gf_drag(460,1000,2)-.5)<.0001);
const web=read('build/web/index.html','utf8');
const portable=read('build/web/GibiFlip-WASM.html','utf8');
const binary=portable.match(/<script id="native-bytes"[^>]*>([^<]+)<\/script>/)[1];
const img=portable.match(/id="demoAsset" href="data:image\/webp;base64,([^"]+)"/)[1];
assert.deepEqual(Buffer.from(binary,'base64'),bytes);
assert.deepEqual(bytes,read('build/web/gibiflip.wasm'));
assert.deepEqual(Buffer.from(img,'base64'),read('build/web/Cabelo.webp'));
for(const html of [portable,web]){
  assert.ok(!/@@\w+@@/.test(html));
  assert.ok(html.includes('Versão 1.0.0'));
  assert.ok(html.includes('Alessandro de Oliveira Faria (A.K.A. Cabelo)'));
  assert.ok(html.includes('Cabelo contra a IA de Aluguel'));
  assert.ok(html.includes('<canvas id="gpu"'));
}
assert.ok(!portable.includes('id="save"'));
assert.ok(portable.includes("connect-src 'self' https:"));
assert.ok(web.includes('id="demoAsset" href="Cabelo.webp"'));
console.log('OK | módulo WebAssembly carregado, funções executadas e arquivos conferidos');
