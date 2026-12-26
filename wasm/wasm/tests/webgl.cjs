// Teste opcional com ANGLE, sem DOM ou janela. Veja o README.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const create=require('../build/gibiflip.js');
const {createWebGLRenderingContext}=require('node-gles-webgl2');

async function open(width,height){
  const gl=createWebGLRenderingContext({width,height,majorVersion:3,webGLCompatibility:true});
  // A API de Node usa inteiros como identificadores e recebe os pixels em RGBA.
  // O Emscripten espera objetos WebGL e canvas. Adapte apenas as assinaturas.
  class Handle{constructor(id){this.id=id}}
  const adapters={
    texImage2D(...args){
      if(args.length===6){
        const [t,level,fmt,f,type,src]=args;
        return gl.texImage2D(t,level,fmt,src.width,src.height,0,f,type,src.data);
      }
      if(args.length===10){const offset=args.pop();args[8]=args[8].subarray(offset)}
      return gl.texImage2D(...args);
    },
    bufferData(target,src,usage,offset,size){
      gl.bufferData(target,size===undefined?src:src.subarray(offset,offset+size),usage);
    },
    bufferSubData(target,pos,src,offset,size){
      gl.bufferSubData(target,pos,size===undefined?src:src.subarray(offset,offset+size));
    }
  };
  const webgl=new Proxy(adapters,{
    get(target,name){
      if(name in target)return target[name];
      if(typeof gl[name]!=='function')return gl[name];
      return (...args)=>{
        const result=gl[name](...args.map(a=>a instanceof Handle?a.id:a));
        if(name.startsWith('create')||name==='getUniformLocation')return new Handle(result);
        return result;
      };
    }
  });
  const canvas={width,height,getContext(kind){
    assert.equal(kind,'webgl2');return webgl;
  }};
  webgl.canvas=canvas;
  globalThis.WebGLRenderingContext=class WebGLRenderingContext{};
  globalThis.window=globalThis;
  globalThis.document={currentScript:null,querySelector:selector=>selector==='#gpu'?canvas:null};
  const wasmBinary=fs.readFileSync(__dirname+'/../build/gibiflip.wasm');
  const runtime=await create({wasmBinary,locateFile:name=>name});
  const limit=runtime._gf_init();
  assert.ok(limit>=width&&limit>=height,'WebGL 2 não inicializou');
  function put(slot,source){
    runtime.sourceCanvas=source;
    assert.equal(runtime._gf_upload(slot),1);
    runtime.sourceCanvas=null;
  }
  function frame(t,edge=1,dir=1){
    const out=new Uint8Array(width*height*4);
    runtime._gf_render(t,edge,dir);
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,out);
    assert.equal(gl.getError(),gl.NO_ERROR);
    return out;
  }
  return {gl,put,frame,ease:runtime._gf_ease,setup:(n,h)=>runtime._gf_size(width,height,n,h)};
}
module.exports=open;
if(require.main===module)(async()=>{
  const width=384,height=256;
  const {gl,put,frame,setup}=await open(width,height);
  try{
    const texture=(r,g,b)=>({width:1,height:1,data:new Uint8Array([r,g,b,255])});
    put(0,texture(250,20,10));put(1,texture(10,20,250));
    for(const cols of [1,2]){
      setup(cols,4/3);
      for(const dir of [1,-1]){
        const at=(buf,x)=>buf.slice(4*(width*128+x),4*(width*128+x)+4);
        const orig=frame(0,1,dir),final=frame(1,1,dir);
        assert.ok(at(orig,100)[0]>220 && at(orig,280)[0]>220);
        assert.ok(at(final,100)[2]>220 && at(final,280)[2]>220);
        for(const edge of [-1,0,1]){
          const middle=frame(.54,edge,dir);
          assert.ok(!Buffer.from(middle).equals(orig));
          assert.ok(!Buffer.from(middle).equals(final));
          assert.ok(at(middle,dir===1?330:54)[2]>150);
        }
      }
    }
    console.log('OK | WebAssembly e WebGL 2 com ANGLE. Testados os dois sentidos, página simples e dupla.');
  }finally{gl.destroy()}
})().catch(e=>{console.error(e);process.exitCode=1});
