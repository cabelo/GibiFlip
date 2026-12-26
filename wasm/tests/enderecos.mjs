import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInThisContext} from 'node:vm';
import {setTimeout as pause} from 'node:timers/promises';
const read=(name)=>readFileSync(new URL('../'+name,import.meta.url));
const Source=runInThisContext(read('src/origem.js').toString()+'\nOrigemGibi;');
const base='https://livros.example/wasm/index.html';
const home='http://127.0.0.1:8080/wasm/';
const disk='file:///home/leitor/GibiFlip.html';
const signed='https://cdn.example/edi%C3%A7%C3%A3o%2001.CBZ?x=a+b&sig=abc%2F%3D#fim';
const linux='/dados/Quadrinhos/Ação & B + 02#.cbz';
const win='D:\\Gibis\\Edição 03.cbr';
const ajax=globalThis.fetch;
assert.equal(Source.query(base),null);
for(const k of ['gibi','file','url','path'])
  assert.equal(Source.query(base+'?'+k+'=um+dois.cbz'),'um dois.cbz');
for(const field of [signed,linux,win,'/gibis/café.cbz']){
  const link=Source.link(base+'?view=1&file=obsoleto.cbz#fim',field);
  assert.equal(Source.query(link),field);
  assert.equal(Source.link(link,null),base+'?view=1');
}
assert.equal(Source.resolve('./volume 1.cbr',base).url,'https://livros.example/wasm/volume%201.cbr');
assert.equal(Source.resolve('/gibis/Cabelo.cbz',home).url,'http://127.0.0.1:8080/gibis/Cabelo.cbz');
assert.equal(Source.resolve(signed,base).name,'edição 01.CBZ');
assert.equal(Source.resolve(signed,base).url,signed.split('#')[0]);
assert.equal(Source.resolve(signed,disk).kind,'web');
for(const value of [linux,win,'./arquivo.cbz','file:///home/leitor/revista.cbr']){
  assert.equal(Source.resolve(value,disk).kind,'pick');
  const src=Source.resolve(value,home,true);
  assert.equal(src.kind,'disk');
  const url=new URL(src.url);
  assert.equal(url.origin,'http://127.0.0.1:8080');
  assert.equal(url.pathname,'/_gibi');
  assert.equal(url.searchParams.get('caminho'),value.replace('file://',''));
}
for(const src of ['','javascript:alert(1)','data:text/html,x','http://outro.example/book.cbz',
  'https://a:b@host.example/test.cbr','//example.com/file','blob:https://example.com/x','file://remoto/gibis/a.cbz']){
  assert.throws(()=>Source.resolve(src,base));
}
const bytes=read('dist/gibis/Cabelo-contra-a-IA-de-Aluguel.cbz');
async function get(src,supply,onProgress){
  const controller=new AbortController();
  globalThis.fetch=async (url,options)=>{
    assert.equal(url,src.url);
    assert.equal(options.method,'GET');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.credentials,src.external?'omit':'same-origin');
    return supply();
  };
  return Source.download(src,controller,onProgress);
}
const cdn=Source.resolve(signed,base);
try{
  const ticks=[];
  const book=await get(cdn,()=>new Response(bytes,{headers:{'Content-Length':bytes.length}}),
                       (n,size)=>ticks.push([n,size]));
  assert.equal(book.name,cdn.name);
  assert.deepEqual(Buffer.from(await book.arrayBuffer()),bytes);
  assert.deepEqual(ticks.pop(),[bytes.length,bytes.length]);
  const archive=await get(Source.resolve('/download?id=123',base),()=>new Response(Buffer.from('526172211a0700','hex')));
  assert.equal(archive.name,'download.cbr');
  assert.equal(archive.type,'application/vnd.rar');
  for(const [supply,pattern] of [
    [()=>new Response(null,{status:404}),/404/],
    [()=>new Response(null,{status:403}),/403/],
    [()=>new Response('ola',{headers:{'Content-Type':'text/html'}}),/HTML/],
    [()=>new Response('abc'),/conteúdo/],
    [()=>new Response(null),/vazio/],
    [()=>new Response('x',{headers:{'Content-Length':1073741825}}),/1 GiB/],
    [()=>{throw new TypeError('fetch failed')},/CORS/]
  ])await assert.rejects(get(cdn,supply),pattern);
  const cancel=new AbortController();
  globalThis.fetch=async()=>new Response(new ReadableStream({start(c){c.enqueue(bytes.subarray(0,20))}}));
  const task=Source.download(cdn,cancel);
  await pause(10);cancel.abort();
  await assert.rejects(task,/cancelada/);
}finally{globalThis.fetch=ajax}
for(const path of ['dist/index.html','dist/wasm/index.html','dist/wasm/GibiFlip-WASM.html']){
  const html=read(path).toString();
  for(const id of ['addressForm','addressValue','issue','selectSource','editSource','retrySource']){
    assert.equal(html.split('id="'+id+'"').length,2,path+' '+id);
  }
  assert.ok(html.includes('setupAddress();'));
  assert.ok(html.includes('initialComic();'));
  assert.ok(!html.includes("connect-src 'none'"));
  assert.ok(!/@@\w+@@/.test(html));
}
console.log('OK | endereços, codificação, HTTPS simulado, progresso, cancelamento e erros');
