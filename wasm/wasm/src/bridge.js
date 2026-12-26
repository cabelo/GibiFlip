// A interface cuida dos arquivos, eventos e imagens decodificadas.
// O módulo C++ mantém as texturas, a malha, a câmera e os passes de desenho.
let native=null;
const display={
  gpu:document.getElementById('gpu'),
  limit:0,
  active:false,
  last:[0,0,1],
  describe(reason=''){
    const status=document.getElementById('renderer');
    status.textContent=this.active?'C++ · WebAssembly · WebGL 2.0':
      native?'C++ · WebAssembly · Canvas 2D':'Modo de compatibilidade · Canvas 2D';
    document.getElementById('engineNote').textContent=reason;
    document.getElementById('engineNote').hidden=!reason;
    document.getElementById('engineTag').textContent=native?'WASM':'2D';
    document.getElementById('engineTag').title=status.textContent;
    document.getElementById('book').classList.toggle('use-gpu',this.active);
  },
  async init(){
    const data=document.getElementById('native-bytes');
    const options={locateFile:name=>new URL(name,document.baseURI).href};
    if(data){
      options.wasmBinary=Uint8Array.from(atob(data.textContent),c=>c.charCodeAt(0));
      data.remove();
    }
    try{
      native=await GibiFlipWasm(options);
    }catch(err){
      console.warn('GibiFlip: falha ao iniciar o módulo',err);
      this.describe('Módulo indisponível. Abra a edição portátil ou inicie o servidor local.');
      return;
    }
    this.gpu.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      this.active=false;
      this.describe('O navegador perdeu o contexto gráfico. A leitura continua em 2D.');
      stopMotion();clearHover();if(view)raster();
    });
    this.gpu.addEventListener('webglcontextrestored',()=>{
      stopMotion();clearHover();this.context();if(view){raster();idleCorner()}
    });
    this.context();
  },
  context(){
    try{
      this.limit=native._gf_init();
      this.active=this.limit>0;
    }catch(e){this.active=false;console.warn('GibiFlip: WebGL 2.0 indisponível',e)}
    this.describe(this.active?'':'WebGL 2.0 indisponível. A leitura e os gestos continuam em 2D.');
  },
  upload(slot,pages,width,height){
    // Desenha somente no carregamento. Cada quadro da animação reutiliza as texturas.
    const scratch=surface(width,height);
    const ctx=scratch.getContext('2d',{alpha:false}), w=width/pages.length;
    try{
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      pages.forEach((page,i)=>paintPage(ctx,page,i*w,0,w,height));
      native.sourceCanvas=scratch;
      if(!native._gf_upload(slot))throw Error('Não foi possível carregar a textura.');
    }finally{
      native.sourceCanvas=null;
      scratch.width=scratch.height=1;
    }
  },
  fail(err){
    console.warn('GibiFlip: renderizador alternativo',err);
    this.active=false;
    this.describe('O navegador bloqueou uma textura. A leitura continua em 2D.');
  },
  setPages(pages,w,h){
    const multi=pages.length===2, px=multi?1.16:1,py=1.34;
    // Limita a memória de cor e profundidade, sobretudo em dispositivos móveis.
    const maxPixels=matchMedia('(pointer:coarse)').matches?3200000:5800000;
    const s=Math.min(1,Math.sqrt(maxPixels/(w*h*px*py)),this.limit/(w*px),this.limit/(h*py));
    const W=Math.max(pages.length,Math.floor(w*s/pages.length)*pages.length);
    const H=Math.max(1,Math.floor(h*s));
    const gw=Math.round(W*px),gh=Math.round(H*py);
    if(this.gpu.width!==gw)this.gpu.width=gw;
    if(this.gpu.height!==gh)this.gpu.height=gh;
    native._gf_size(gw,gh,pages.length,h*pages.length/w);
    this.upload(0,pages,W,H);
    this.frame(0,0,1);
  },
  frame(t,edge,dir){
    if(!this.active)return;
    this.last=[t,edge,dir];
    native._gf_render(t,edge,dir);
  },
  turn(pages,dir,w,h){
    const s=Math.min(1,this.limit/w,this.limit/h);
    this.upload(1,pages,Math.max(pages.length,Math.floor(w*s/pages.length)*pages.length),Math.max(1,Math.floor(h*s)));
    return {frame:(t,edge)=>this.frame(t,edge,dir),reset:()=>this.frame(0,0,1)};
  }
};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&display.active)display.frame(...display.last);
});

