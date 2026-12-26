
const $=id=>document.getElementById(id),on=(id,type,fn,options)=>$(id).addEventListener(type,fn,options);
const click=(id,fn)=>on(id,'click',fn);
// A edição portátil incorpora a HQ. O servidor fornece o mesmo recurso separadamente.
let selectedDemo=null;
const demoBook={title:'Cabelo contra a IA de Aluguel',path:$('demoAsset').href,columns:6,rows:3};
const pageDescriptions=[
  "Na capa, Cabelo segura um chip com o símbolo do infinito. Uma cúpula azul protege Bebedouro da Nuvem. A chamada diz “Na nuvem, a IA é deles. A conta é sua.”",
  "Faltam dez minutos para Bebedouro ficar sem água. Bia avisa Cabelo que as bombas pararam. Ele pergunta pela IA da central.",
  "A IA pede dados dos moradores. Bia nega o acesso. Cabelo explica que só pessoas autorizadas podem consultar esses dados.",
  "Uma IA aprendeu o segredo industrial de uma fábrica e mostrou o projeto a um concorrente. Na central, o preço por token triplicou.",
  "A Nuvem exige a planta sigilosa da rede. Acabaram os tokens. Cabelo pede que Bia não envie nada e fecha a maleta.",
  "Faltam três minutos. Cabelo chega com o servidor MultiCortex e pergunta se a IA pode ir até os dados.",
  "Meses antes, Cabelo observou como os centros de dados consumiam eletricidade e retiravam água dos rios para resfriar os servidores.",
  "Preocupado com o futuro do planeta, Cabelo pensou em usar as máquinas que as empresas já tinham. Assim nasceu o projeto MultiCortex em Bebedouro.",
  "Com computação heterogênea, Cabelo põe a CPU para coordenar as tarefas e o FPGA para filtrar os sinais dos sensores.",
  "A GPU calcula em paralelo e a NPU executa a rede neural. Cabelo otimiza o hardware com a arquitetura XPU e testa o servidor com refrigeração a ar.",
  "De volta à central, Bia autoriza apenas o manual e os registros das bombas. Cabelo tira o cabo de internet para o teste.",
  "A Nuvem lança raios. Mesmo sem internet, a IA local recomenda verificar o relé da bomba três.",
  "A equipe troca o relé queimado. Bia aperta o botão verde quando restam dois segundos.",
  "A água volta a correr. Uma menina enche um copo na torneira. Cabelo e Bia comemoram.",
  "Nenhum byte saiu da central. Um padeiro pede ajuda. Cabelo decide criar uma IA para cada empresa.",
  "A IA da padaria conhece as receitas. A IA da fábrica cuida dos projetos e não tem acesso à receita do pão.",
  "Cabelo explica que não há cobrança por token. O limite é a capacidade da máquina. Bia pergunta se os tokens são infinitos. Cabelo brinca que o café é que acabou.",
  "De Bebedouro para o mundo. A Nuvem recua e cada empresa protege sua própria IA. Fim."
];
function missingDemo(show){
  $('missing').hidden=!show;
  for(const id of ['thumbBtn','single','double','bookmark','slider','counter','minus','plus','zoom']){
    $(id).disabled=show;
  }
  if(show){$('name').textContent='GibiFlip';$('format').hidden=true;$('next').disabled=true;$('previous').disabled=true}
  else $('format').hidden=false;
}
const pressed=(id,yes)=>$(id).setAttribute('aria-pressed',String(yes));
const label=(id,s)=>{$(id).title=s;$(id).setAttribute('aria-label',s)};
const storage={
  get(k,d){try{return JSON.parse(localStorage.getItem('gibi3:'+k))??d}catch{return d}},
  set(k,v){try{localStorage.setItem('gibi3:'+k,JSON.stringify(v))}catch{}}
};
let messageTimer;
function notice(s,ms=2600){
  clearTimeout(messageTimer);$('notice').textContent=s;$('notice').hidden=false;
  messageTimer=setTimeout(()=>$('notice').hidden=true,ms);
}
async function decode(url){
  const img=new Image();img.decoding='async';img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight)throw Error('Imagem inválida');
  return img;
}

class Comic{
  constructor(file){
    this.demo=!file;
    this.title=file&&file.name!=='Cabelo-contra-a-IA-de-Aluguel.cbz'?file.name.replace(/\.(cbr|cbz|rar|zip)$/i,''):demoBook.title;
    this.id=file?'file:'+JSON.stringify([file.name,file.size,file.lastModified]):'cabelo-escravidao-ia-1';
    this.file=file;this.format='Demo';this.count=demoBook.rows*demoBook.columns;
    this.cache=new Map();this.pending=new Map();this.blobs=[];this.atlas=null;
    this.marks=new Set(storage.get(this.id+':marks',[]));
    this.ratio=.75;this.wide=new Set();this.decoding=new Map();this.pixels=0;
  }
  async init(localDemo){
    if(this.demo){
      const url=localDemo?URL.createObjectURL(localDemo):demoBook.path;
      try{this.atlas=await decode(url)}
      catch{throw Error('Não foi possível abrir Cabelo.webp. Confira o nome e a pasta do arquivo.')}
      finally{if(localDemo)URL.revokeObjectURL(url)}
      const img=this.atlas;
      if(img.naturalWidth%demoBook.columns||img.naturalHeight%demoBook.rows||img.naturalWidth*2!==img.naturalHeight*3)throw Error('Escolha a imagem Cabelo.webp que acompanha o leitor.');
      return;
    }
    const url=URL.createObjectURL(new Blob([$('worker-source').textContent],{type:'text/javascript'}));
    try{this.worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
    await new Promise((resolve,reject)=>{
      this.fail=reject;
      this.worker.onerror=e=>{
        e.preventDefault();this.dead=true;
        reject(Error('O navegador não conseguiu iniciar o leitor de arquivos.'));
        for(const p of this.pending.values())p.reject(Error('Falha de leitura.'));
        this.pending.clear();
      };
      this.worker.onmessage=({data:d})=>{
        if(d.kind==='blob'){
          this.blobs[d.index]=d.blob;
          if(opening===this)$('loading').textContent='Abrindo CBR · '+d.current+' de '+d.total;
        }else if(d.kind==='ready'){
          this.format=d.format;this.count=d.count;
          if(this.format==='CBR'){this.worker.terminate();this.worker=null}
          resolve();
        }else if(d.index!=null){
          const p=this.pending.get(d.index);this.pending.delete(d.index);
          if(d.kind==='error')p?.reject(Error(d.notice));else p?.resolve(d.blob);
        }else if(d.kind==='error')reject(Error(d.notice));
      };
      this.worker.postMessage({file:this.file});
    });
    this.fail=null;this.file=null;
  }
  async read(i){
    if(this.closed||this.dead)throw Error('Leitura encerrada.');
    if(this.demo){
      const img=this.atlas,w=img.naturalWidth/demoBook.columns,h=img.naturalHeight/demoBook.rows;
      return {img,x:(i%demoBook.columns)*w,y:Math.floor(i/demoBook.columns)*h,w,h};
    }
    const blob=this.blobs[i]||await new Promise((resolve,reject)=>{
      this.pending.set(i,{resolve,reject});this.worker.postMessage({index:i});
    });
    if(this.closed)throw Error('Leitura encerrada.');
    const url=URL.createObjectURL(blob);
    try{
      const img=await decode(url);return {img,x:0,w:img.naturalWidth,h:img.naturalHeight};
    }finally{URL.revokeObjectURL(url)}
  }
  async page(i){
    if(this.cache.has(i)){
      const p=this.cache.get(i);this.cache.delete(i);this.cache.set(i,p);return p;
    }
    if(this.decoding.has(i))return this.decoding.get(i);
    const request=this.read(i).catch(()=>({broken:true,w:3,h:4})).then(p=>{
      this.decoding.delete(i);
      if(!this.closed){
        if(p.w>1.1*p.h)this.wide.add(i);
        this.cache.set(i,p);this.pixels+=p.w*p.h;
        while(this.cache.size>10||this.cache.size>2&&this.pixels>36000000){
          const [key,old]=this.cache.entries().next().value;
          this.pixels-=old.w*old.h;this.cache.delete(key);
        }
      }
      return p;
    });
    this.decoding.set(i,request);return request;
  }
  close(){
    this.closed=true;this.worker?.terminate();this.fail?.(Error('Cancelado.'));
    for(const p of this.pending.values())p.reject(Error('Leitura encerrada.'));
    this.pending.clear();this.cache.clear();this.blobs=[];this.atlas=null;
  }
}
const app=$('app'),stage=$('stage'),book=$('book'),paper=$('paper'),slider=$('slider');
const prefs={theme:'night',animation:!matchMedia('(prefers-reduced-motion: reduce)').matches,rtl:false,cover:false,...storage.get('prefs',{})};
let comic,opening,view,layoutChoice=0,version=0;
let zoom=1,panX=0,panY=0,fitWidth=0,fitHeight=0;
let motion,queued,hover,hoverToken=0,zoomTimer,resizeFrame,workingTimer;
let gesture,pinch,contacts=new Map(),tapTimer,lastTap;
const focusMode=()=>app.classList.contains('focus');
const dirSign=()=>prefs.rtl?-1:1;
const baseIndex=i=>Math.floor((i-Number(prefs.cover))/2)*2+Number(prefs.cover);
function columns(c=comic,i=view?.anchor??0){
  if(layoutChoice)return layoutChoice;
  if(stage.clientWidth<=stage.clientHeight*1.072||stage.clientWidth<=580||c.count===1)return 1;
  const first=baseIndex(i);
  return c.wide.has(first)||c.wide.has(first+1)?1:2;
}
function indices(i,c=comic){
  i=clamp(Math.floor(i)||0,0,c.count-1);
  if(columns(c,i)===1||i===0&&prefs.cover)return [i];
  const first=native?native._gf_page(i,c.count,2,+prefs.cover):baseIndex(i);
  return first+1<c.count?[first,first+1]:[first];
}
const sequence=(ids,dir)=>dir>0?ids[ids.length-1]+1:ids[0]-1;
const inRange=i=>comic&&i>=0&&i<comic.count;
const folio=ids=>ids.length===1?String(ids[0]+1):(ids[0]+1)+'–'+(ids[1]+1);
const currentMark=()=>view?.ids.find(i=>comic.marks.has(i));
async function getView(c,i){
  let ids=indices(i,c),pages=await Promise.all(ids.map(n=>c.page(n)));
  const corrected=indices(i,c);
  if(corrected.length!==ids.length){ids=corrected;pages=await Promise.all(ids.map(n=>c.page(n)))}
  if(prefs.rtl)pages.reverse();
  const ratios=pages.filter(p=>!p.broken).map(p=>p.w/p.h);
  const ratio=ratios.length?ratios.reduce((x,y)=>x+y,0)/ratios.length:c.ratio;
  return {ids,pages,ratio:clamp(ratio,.22,3.6),anchor:clamp(i,0,c.count-1)};
}
function progress(v){
  const p=slider.max>1?(v-1)/(slider.max-1):1;
  slider.style.setProperty('--percent',100*p+'%');
  $('peek').style.left='calc('+100*p+'% + '+(7.5-15*p)+'px)';
}
function sync(){
  if(!view)return;
  const {ids}=view,last=ids[ids.length-1],range=folio(ids);
  app.classList.toggle('demo',comic.demo);
  $('name').textContent=comic.title;$('name').title=comic.title;$('format').textContent=comic.format;
  $('folio').textContent=range;$('count').textContent=comic.count;
  slider.max=comic.count;slider.value=last+1;progress(last+1);slider.disabled=comic.count===1;
  slider.setAttribute('aria-valuetext',range+' de '+comic.count);
  paper.setAttribute('aria-label',comic.title+', '+(ids.length>1?'páginas ':'página ')+range+' de '+comic.count);
  if(comic.demo)paper.setAttribute('aria-description',ids.map(i=>pageDescriptions[i]).join(' '));
  else paper.removeAttribute('aria-description');
  for(const [id,s] of [['previous',-1],['next',1]]){
    const dir=s*dirSign();$(id).disabled=!inRange(sequence(ids,dir));
    label(id,dir>0?'Próxima página':'Página anterior');
  }
  pressed('single',columns()===1);pressed('double',columns()===2);
  pressed('bookmark',currentMark()!=null);label('bookmark',currentMark()!=null?'Remover marcador (M)':'Marcar página (M)');
  document.title=comic.title+' · GibiFlip WASM';
}
function place(){
  const dx=Math.max(0,(fitWidth*zoom-stage.clientWidth)/2+10);
  const dy=Math.max(0,(fitHeight*zoom-stage.clientHeight)/2+10);
  panX=clamp(panX,-dx,dx);panY=clamp(panY,-dy,dy);
  book.style.transform='translate(-50%,-50%) translate('+panX+'px,'+panY+'px) scale('+zoom+')';
  $('zoom').textContent=Math.round(zoom*100)+'%';
  $('minus').disabled=zoom<=.5;$('plus').disabled=zoom>=5;
  app.classList.toggle('zoomed',zoom>1.001);
}
function raster(){
  if(!view)return;
  const cols=view.pages.length;
  const dpr=Math.min(Math.max(devicePixelRatio,1.75)*Math.max(zoom,1),Math.sqrt(14000000/(fitWidth*fitHeight)),7600/Math.max(fitWidth,fitHeight));
  const w=cols*Math.ceil(fitWidth*dpr/cols),h=Math.ceil(fitHeight*dpr);
  if(display.active){
    try{display.setPages(view.pages,w,h);return}
    catch(err){display.fail(err)}
  }
  paper.width=w;paper.height=h;
  renderPaper(paper,view.pages);
}
function fit(){
  if(!view)return;
  const W=stage.clientWidth,H=stage.clientHeight,aspect=view.ratio*view.pages.length;
  const side=W<=570?11:focusMode()?15:W>1050?107:W>760?78:59;
  const gap=focusMode()?13:H<=475?14:clamp(H*.045,18,42);
  fitHeight=native?native._gf_fit(W,H,aspect,+focusMode()):Math.max(1,Math.floor(Math.min((W-2*side)/aspect,H-gap*2)));
  fitWidth=Math.max(1,Math.round(fitHeight*aspect));
  const inset=(W-fitWidth)/2,btn=$('next').offsetWidth;
  stage.style.setProperty('--gap',Math.round(Math.max(10,(inset-btn)/2))+'px');
  book.style.width=fitWidth+'px';book.style.height=fitHeight+'px';
  book.classList.toggle('solo',view.pages.length===1);
  place();raster();book.classList.add('active');
}
function settle(next,remember=true){
  view=next;zoom=1;panX=panY=0;fit();sync();
  if(remember&&!comic.demo)storage.set(comic.id+':page',view.anchor);
  if(next.pages.some(p=>p.broken))notice('Uma das páginas não pôde ser exibida. Você pode continuar a leitura.',4000);
  for(const dir of [1,-1]){
    const i=sequence(view.ids,dir);
    if(inRange(i))indices(i).forEach(n=>comic.page(n));
  }
  idleCorner();
}
async function refresh(){
  if(!view)return;
  stopMotion();clearHover();
  const token=++version,c=comic,next=await getView(c,view.anchor);
  if(token===version&&comic===c)settle(next,false);
}
function cancelOpen(){
  const old=opening;opening=null;old?.close();$('busy').hidden=true;
  if(old&&!comic){
    if(linkPending)linkError('A abertura foi cancelada.');
    else missingDemo(true);
  }
}
async function openComic(file,localDemo,fromURL=false){
  cancelOpen();stopMotion();clearHover();closePanels();clearTimeout(tapTimer);$('notice').hidden=true;
  if(!fromURL)clearSource();
  $('issue').hidden=true;
  const c=new Comic(file);opening=c;
  $('busy').hidden=c.demo;$('loading').textContent='Abrindo gibi…';
  const loadingTimer=c.demo?setTimeout(()=>{if(opening===c)$('busy').hidden=false},350):0;
  try{
    await c.init(localDemo);
    if(opening!==c)return;
    const i=c.demo?0:clamp(Number(storage.get(c.id+':page',0))||0,0,c.count-1);
    let next=await getView(c,i);
    if(opening!==c)return;
    if(next.pages.every(p=>p.broken)){
      for(let j=0;j<Math.min(12,c.count);j++){
        if(opening!==c)return;
        if(!(await c.page(j)).broken){next=await getView(c,j);break}
      }
      if(next.pages.every(p=>p.broken))throw Error('As imagens estão danificadas ou não são compatíveis com este navegador.');
    }
    if(opening!==c)return;
    ++version;stopMotion();clearHover();comic?.close();
    if(c.demo&&localDemo)selectedDemo=localDemo;
    comic=c;opening=null;linkPending=false;missingDemo(false);c.ratio=next.ratio;$('busy').hidden=true;settle(next,false);
    if(!c.demo&&i>0)notice('Leitura retomada na página '+(next.anchor+1)+'.');
  }catch(err){
    if(c!==opening)return;
    cancelOpen();
    if(fromURL&&!comic){linkError(err.message||'Não foi possível abrir o arquivo.');return}
    if(!c.demo||localDemo||comic)notice(err.message||'Não foi possível abrir o gibi.',5400);
  }finally{clearTimeout(loadingTimer)}
}
function point(e){
  const r=stage.getBoundingClientRect();
  return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2};
}
function magnify(v,p={x:0,y:0}){
  if(!view||opening)return;
  stopMotion();clearHover();
  const next=clamp(v,.5,5),s=next/zoom;
  panX=p.x-(p.x-panX)*s;panY=p.y-(p.y-panY)*s;zoom=next;
  if(zoom<=1)panX=panY=0;
  place();clearTimeout(zoomTimer);
  zoomTimer=setTimeout(()=>{if(!motion){raster();idleCorner()}},110);
}
function toggleFocus(){
  clearHover();stopMotion();app.classList.toggle('focus');
  for(const el of document.querySelectorAll('.bar'))el.inert=focusMode();
  fit();
}
function closePanels(){for(const p of document.querySelectorAll('dialog[open]'))p.close()}
function opened(){return !!document.querySelector('dialog[open]')}
function show(id){closePanels();clearHover();clearTimeout(tapTimer);$(id).showModal()}
function layout(n){layoutChoice=n;refresh()}
function mark(){
  if(!view)return;
  const old=currentMark(),n=old??view.anchor;
  if(old==null){comic.marks.add(n);notice('Página '+(n+1)+' marcada.')}
  else{comic.marks.delete(n);notice('Marcador removido.')}
  storage.set(comic.id+':marks',[...comic.marks]);sync();
}

function makeCurl(target,physical){
  const cols=view.pages.length;
  const scale=Math.min(Math.max(devicePixelRatio,1.25),Math.sqrt(2300000/(fitWidth*fitHeight)));
  const w=Math.max(cols,Math.round(fitWidth*scale/cols)*cols),h=Math.max(1,Math.round(fitHeight*scale));
  let pages=target.pages;
  if(cols===2&&pages.length===1)pages=physical===1?[pages[0],null]:[null,pages[0]];
  if(cols===1&&pages.length===2)pages=[pages[physical===1?1:0]];
  if(display.active){
    try{return display.turn(pages,physical,w,h)}
    catch(err){display.fail(err);raster()}
  }
  const dest=surface(w,h);
  renderPaper(dest,pages);
  return new PaperCurl($('curl'),paper,dest,cols,physical);
}
function clearHover(){
  ++hoverToken;
  if(hover){cancelAnimationFrame(hover.raf);hover.curl.reset();hover=null}
}
async function cornerPreview(physical,edge,amount){
  if(!view||!prefs.animation||motion||opening||zoom!==1||opened()||contacts.size)return;
  const index=sequence(view.ids,physical*dirSign());
  if(!inRange(index)){clearHover();return}
  if(hover?.edge===edge&&hover?.physical===physical&&hover?.amount===amount)return;
  if(!hover||hover.physical!==physical||hover.edge!==edge){
    clearHover();
    const token=hoverToken,to=await getView(comic,index);
    if(token!==hoverToken||motion||contacts.size||!prefs.animation)return;
    hover={curl:makeCurl(to,physical),edge,physical,t:0};
  }
  const h=hover;
  cancelAnimationFrame(h.raf);h.amount=amount;
  const start=performance.now(),from=h.t;
  const run=now=>{
    if(h!==hover)return;
    const p=clamp((now-start)/180,0,1);
    h.t=from+(amount-from)*(1-(1-p)**3);h.curl.frame(h.t,h.edge);
    if(p<1)h.raf=requestAnimationFrame(run);
    else if(!amount)clearHover();
  };
  h.raf=requestAnimationFrame(run);
}
function idleCorner(){
  if(!motion&&view&&zoom===1&&prefs.animation&&!opened()&&!contacts.size){
    if(comic.demo&&view.ids[0]===0&&!focusMode()&&stage.clientWidth>570&&inRange(sequence(view.ids,1))){
      cornerPreview(dirSign(),1,display.active ? .070 : .035);
    }else if(hover)cornerPreview(hover.physical,hover.edge,0);
  }
}
function stopMotion(){
  clearTimeout(workingTimer);queued=null;
  if(motion){cancelAnimationFrame(motion.raf);motion.curl?.reset();motion=null}
}
function finishTurn(m,complete){
  if(motion!==m)return;
  clearTimeout(workingTimer);m.curl?.reset();motion=null;
  if(complete)settle(m.to);else{sync();idleCorner()}
  const i=queued;queued=null;
  if(i!=null&&inRange(i))navigate(i);
}
function animateTurn(m,complete){
  if(m!==motion||!m.to)return;
  if(!prefs.animation)return finishTurn(m,complete);
  const target=complete?1:0,start=performance.now(),from=m.t;
  const delta=Math.abs(target-from),ms=(complete?690:420)*Math.pow(delta,.65);
  if(delta<.004)return finishTurn(m,complete);
  cancelAnimationFrame(m.raf);
  const frame=now=>{
    if(motion!==m)return;
    const u=clamp((now-start)/ms,0,1);
    const eased=native?native._gf_ease(u,+m.interactive):(m.interactive?1-(1-u)**2.2:u*u*(3-2*u));
    m.t=from+(target-from)*eased;
    if(u===1){finishTurn(m,complete);return}
    m.curl.frame(m.t,m.edge);m.raf=requestAnimationFrame(frame);
  };
  m.raf=requestAnimationFrame(frame);
}
function navigate(index,drag=null){
  if(opening||!view||!inRange(index))return;
  if(motion){if(!drag)queued=index;return}
  if(view.ids.includes(index)){
    view.anchor=index;sync();
    if(!comic.demo)storage.set(comic.id+':page',index);
    return;
  }
  ++version;clearTimeout(tapTimer);clearTimeout(zoomTimer);
  const physical=(index>view.ids[0]?1:-1)*dirSign();
  const edge=drag?.edge??(hover?.physical===physical?hover.edge:.82);
  const initial=hover?.physical===physical&&hover.edge*edge>0?hover.t:0;
  clearHover();
  if(zoom!==1){zoom=1;panX=panY=0;place();raster()}
  const m={physical,edge,index,t:initial,interactive:!!drag,done:!drag,complete:true};
  motion=m;if(drag)drag.turn=m;
  workingTimer=setTimeout(()=>{if(motion===m&&!m.to)notice('Carregando página…',900)},420);
  getView(comic,index).then(target=>{
    if(motion!==m)return;
    clearTimeout(workingTimer);m.to=target;
    if(prefs.animation){m.curl=makeCurl(target,m.physical);m.curl.frame(m.t,m.edge)}
    if(m.done)animateTurn(m,m.complete);
  });
}
function step(dir){
  if(!view||opening||motion?.interactive&&!motion.done)return;
  const base=queued??motion?.index;
  const next=sequence(base==null?view.ids:indices(base),dir);
  if(inRange(next))navigate(next);
  else if(!motion)notice(dir>0?'Fim do gibi.':'Início do gibi.',1400);
}
function follow(g,e){
  const m=g.turn;if(!m||motion!==m)return;
  const dx=(g.startX-e.clientX)*m.physical,dy=g.startY-e.clientY;
  m.t=native?native._gf_drag(dx,fitWidth,view.ids.length):clamp(dx/(fitWidth*(view.ids.length===2?.92:1.04)),0,.999);
  m.edge=clamp(g.edge+dy/(fitHeight*.48),-1,1);
  if(m.curl&&!m.raf){
    m.raf=requestAnimationFrame(()=>{
      m.raf=0;if(motion===m&&!m.done)m.curl.frame(m.t,m.edge);
    });
  }
}
function finishDrag(g,e,canceled){
  const m=g.turn;if(!m||motion!==m)return;
  const dx=(g.startX-e.clientX)*m.physical;
  const elapsed=Math.max(1,performance.now()-g.time),fast=dx/elapsed>.32;
  m.done=true;
  m.complete=!canceled&&(native?!!native._gf_commit(dx,fitWidth,elapsed,m.t):(m.t>.21||dx>Math.min(115,fitWidth*.19)||fast&&dx>22));
  if(m.to)animateTurn(m,m.complete);
  else if(!m.complete){stopMotion();idleCorner()}
}
const distancePoints=([a,b])=>Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
const midPoint=([a,b])=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function down(e){
  if(!view||opening||e.button!==0)return;
  const pt=point(e),rect=book.getBoundingClientRect();
  if(!contacts.size&&!book.contains(e.target)&&zoom<=1&&!focusMode()&&e.pointerType!=='touch')return;
  if(motion&&!motion.interactive&&!contacts.size)return;
  $('table').setPointerCapture(e.pointerId);contacts.set(e.pointerId,pt);
  if(contacts.size>=2){
    clearTimeout(tapTimer);lastTap=null;gesture=null;stopMotion();clearHover();
    const points=[...contacts.values()];
    pinch={length:distancePoints(points),zoom,center:midPoint(points),panX,panY};
    return;
  }
  const sx=(e.clientX-rect.left)/rect.width,sy=(e.clientY-rect.top)/rect.height;
  gesture={startX:e.clientX,startY:e.clientY,panX,panY,time:performance.now(),sx,sy,
    edge:clamp((sy-.5)*2.2,-1,1),changed:false,canPan:zoom>1,point:pt};
}
function move(e){
  if(!contacts.has(e.pointerId)){
    if(e.pointerType==='mouse'&&view&&!motion&&!opening&&zoom===1&&!contacts.size&&prefs.animation){
      const r=book.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
      if(x>=0&&x<=r.width&&y>=0&&y<=r.height&&Math.min(x,r.width-x)<Math.min(75,r.width*.12)&&Math.min(y,r.height-y)<Math.min(92,r.height*.18)){
        cornerPreview(x>r.width/2?1:-1,y>r.height/2?1:-1,display.active ? .108 : .065);
      }else idleCorner();
    }
    return;
  }
  contacts.set(e.pointerId,point(e));
  if(pinch&&contacts.size>=2){
    const points=[...contacts.values()],p=pinch;
    const z=clamp(p.zoom*distancePoints(points)/p.length,1,5),c=midPoint(points);
    panX=c.x-(p.center.x-p.panX)*z/p.zoom;panY=c.y-(p.center.y-p.panY)*z/p.zoom;
    zoom=z;place();return;
  }
  if(!gesture)return;
  const g=gesture,dx=e.clientX-g.startX,dy=e.clientY-g.startY;
  if(!g.changed&&Math.hypot(dx,dy)>6){g.changed=true;clearTimeout(tapTimer);lastTap=null}
  if(!g.changed)return;
  if(g.canPan){panX=g.panX+dx;panY=g.panY+dy;place();return}
  if(!g.turn&&Math.abs(dx)>7&&Math.abs(dx)>Math.abs(dy)*.38){
    const dir=dx<0?dirSign():-dirSign();
    navigate(sequence(view.ids,dir),g);
  }
  follow(g,e);
}
function handleTap(g){
  const now=performance.now();
  if(lastTap&&now-lastTap.time<300&&Math.hypot(g.startX-lastTap.x,g.startY-lastTap.y)<45){
    clearTimeout(tapTimer);lastTap=null;magnify(zoom>1?1:2.15,g.point);return;
  }
  const center=g.sy<0||g.sy>1||g.sx>.34&&g.sx<.66;
  if(!center&&zoom<=1&&!focusMode()&&(g.sx<.16||g.sx>.84)){
    step(g.sx>.5?dirSign():-dirSign());return;
  }
  lastTap={time:now,x:g.startX,y:g.startY};
  clearTimeout(tapTimer);
  tapTimer=setTimeout(()=>{
    lastTap=null;
    if(center||zoom>1)toggleFocus();else step(g.sx>.5?dirSign():-dirSign());
  },282);
}
function up(e){
  if(!contacts.has(e.pointerId))return;
  contacts.delete(e.pointerId);
  const canceled=e.type!=='pointerup';
  if(pinch){
    if(contacts.size===0){pinch=null;raster();idleCorner()}
    return;
  }
  const g=gesture;gesture=null;
  if(!g)return;
  if(g.turn)finishDrag(g,e,canceled);
  else if(!canceled&&!g.changed)handleTap(g);
}
on('table','pointerdown',down);
on('table','pointermove',move);
on('table','pointerleave',()=>{if(!contacts.size)idleCorner()});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])on('table',ev,up);
on('table','wheel',e=>{
  if(!view||motion||opening||e.defaultPrevented)return;
  if(!book.contains(e.target)&&zoom<=1)return;
  e.preventDefault();
  if(Math.abs(e.deltaX)>Math.abs(e.deltaY)&&zoom>1){panX-=e.deltaX;panY-=e.deltaY;place();return}
  const n=e.deltaY*(e.deltaMode===1?24:e.deltaMode===2?400:1);
  let q=clamp(zoom*Math.exp(clamp(-n*.0024,-.38,.38)),.5,5);
  if((zoom>1&&q<1)||(zoom<1&&q>1))q=1;
  magnify(q,point(e));
},{passive:false});


let observer,thumbRun=0,thumbQueue=[],thumbActive=0;
function resetThumbs(){
  ++thumbRun;observer?.disconnect();thumbQueue=[];thumbActive=0;
  $('previews').replaceChildren();
}
async function drawThumb(node,token){
  const idx=+node.dataset.index,c=node.querySelector('canvas'),p=await comic.page(idx);
  if(token!==thumbRun||!node.isConnected)return;
  c.width=266;c.height=Math.round(266/clamp(comic.ratio,.45,1.7));
  const ctx=c.getContext('2d');
  ctx.imageSmoothingQuality='high';paintPage(ctx,p,0,0,c.width,c.height);
}
function queueThumbs(token){
  while(token===thumbRun&&thumbQueue.length&&thumbActive<2){
    const node=thumbQueue.shift();
    if(!node.rendering||node.done)continue;
    ++thumbActive;node.done=true;
    drawThumb(node,token).finally(()=>{
      if(token===thumbRun){--thumbActive;queueThumbs(token)}
    });
  }
}
function showThumbs(marksOnly=false){
  if(!comic||!view)return;
  resetThumbs();
  const token=thumbRun,pane=$('previews'),dia=$('thumbnails');
  pressed('allPages',!marksOnly);pressed('marksTab',marksOnly);
  if(!dia.open)show('thumbnails');
  const numbers=marksOnly?[...comic.marks].filter(inRange).sort((x,y)=>x-y):Array.from({length:comic.count},(_,i)=>i);
  if(!numbers.length){
    const msg=document.createElement('p');msg.textContent='Use o marcador no topo da tela para guardar as suas páginas favoritas.';pane.append(msg);return;
  }
  const fragment=document.createDocumentFragment();
  pane.style.setProperty('--ratio',clamp(comic.ratio,.45,1.7));
  for(const n of numbers){
    const b=document.createElement('button');b.className='thumb';b.dataset.index=n;
    b.setAttribute('aria-label','Página '+(n+1));
    if(view.ids.includes(n)){b.classList.add('current');b.setAttribute('aria-current','page')}
    b.append(document.createElement('canvas'),String(n+1));
    if(comic.marks.has(n))b.insertAdjacentHTML('beforeend','<svg aria-hidden="true"><use href="#i-mark"/></svg>');
    fragment.append(b);
  }
  pane.append(fragment);pane.scrollTop=0;
  pane.querySelector('.current')?.scrollIntoView({block:'center',behavior:'instant'});
  observer=new IntersectionObserver(entries=>{
    if(token!==thumbRun)return;
    for(const entry of entries){
      const node=entry.target;node.rendering=entry.isIntersecting;
      if(entry.isIntersecting&&!node.done)thumbQueue.push(node);
    }
    queueThumbs(token);
  },{root:pane,rootMargin:'170px 0px'});
  for(const node of pane.children)observer.observe(node);
}
on('previews','click',e=>{
  const btn=e.target.closest('button');if(!btn)return;
  $('thumbnails').close();navigate(+btn.dataset.index);
});
on('thumbnails','close',resetThumbs);
click('allPages',()=>showThumbs());click('marksTab',()=>showThumbs(true));click('thumbBtn',()=>showThumbs());
function jump(){
  if(!comic)return;
  $('number').max=comic.count;$('number').value=view.anchor+1;
  $('jumpLabel').textContent='Escolha uma página de 1 a '+comic.count+'.';
  show('jump');$('number').focus();$('number').select();
}
on('jumpForm','submit',e=>{e.preventDefault();$('jump').close();navigate(+$('number').value-1)});
click('counter',jump);
let scrubbing=false;
on('slider','input',()=>{
  if(!comic)return;
  scrubbing=true;const v=+slider.value;
  const range=folio(indices(v-1));$('peek').hidden=false;$('peek').textContent=range;
  $('folio').textContent=range;slider.setAttribute('aria-valuetext',range+' de '+comic.count);progress(v);
});
function commitScrub(){
  $('peek').hidden=true;if(!scrubbing)return;
  scrubbing=false;navigate(+slider.value-1);
}
for(const ev of ['change','blur','pointerup'])on('slider',ev,commitScrub);
on('slider','pointercancel',()=>{scrubbing=false;$('peek').hidden=true;sync()});
on('slider','keydown',e=>{
  if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();step(['ArrowRight','ArrowUp'].includes(e.key)?1:-1);
  }
});
function applyPrefs(){
  stage.dataset.theme=prefs.theme;
  for(const btn of document.querySelectorAll('.themes button'))btn.setAttribute('aria-pressed',String(btn.dataset.theme===prefs.theme));
  for(const id of ['animation','cover','rtl'])$(id).checked=!!prefs[id];
}
for(const btn of document.querySelectorAll('.themes button')){
  btn.addEventListener('click',()=>{prefs.theme=btn.dataset.theme;applyPrefs();storage.set('prefs',prefs)});
}
for(const id of ['animation','cover','rtl']){
  on(id,'change',()=>{
    prefs[id]=$(id).checked;storage.set('prefs',prefs);
    if(id==='animation'){clearHover();if(motion?.to)finishTurn(motion,true)}
    else refresh();
  });
}
for(const dia of document.querySelectorAll('dialog')){
  dia.querySelector('.close').addEventListener('click',()=>dia.close());
  dia.addEventListener('click',e=>{
    const r=dia.getBoundingClientRect();
    if(e.target===dia&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dia.close();
  });
  dia.addEventListener('close',()=>{if(!opened())idleCorner()});
}
const fsActive=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
function updateFull(){
  $('full').querySelector('use').setAttribute('href',fsActive()?'#i-restore':'#i-expand');
  label('full',fsActive()?'Sair da tela cheia (F)':'Tela cheia (F)');
}
async function toggleFull(){
  try{
    if(fsActive()){
      if(document.exitFullscreen)await document.exitFullscreen();else document.webkitExitFullscreen();
    }else{
      if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
      else if(document.documentElement.webkitRequestFullscreen)document.documentElement.webkitRequestFullscreen();
      else throw Error();
    }
  }catch{
    toggleFocus();if(focusMode())notice('Modo de foco. Toque no centro para voltar.');
  }
  updateFull();
}
document.addEventListener('fullscreenchange',updateFull);
document.addEventListener('webkitfullscreenchange',updateFull);
click('full',toggleFull);
click('settingsBtn',()=>show('settings'));click('helpBtn',()=>show('help'));click('sample',()=>openComic(null,selectedDemo));
for(const id of ['aboutBtn','brand'])click(id,()=>show('about'));
if(location.protocol==='file:'&&$('save'))$('save').hidden=true;
click('bookmark',mark);click('single',()=>layout(1));click('double',()=>layout(2));
click('next',()=>step(dirSign()));click('previous',()=>step(-dirSign()));
click('retry',()=>$('atlasFile').click());
on('atlasFile','change',e=>{
  const f=e.target.files[0];e.target.value='';if(f)openComic(null,f);
});
click('pick',()=>$('file').click());click('open',()=>$('file').click());click('cancel',cancelOpen);
on('file','change',e=>{const f=e.target.files[0];e.target.value='';if(f)openComic(f)});
const levels=[.5,.75,1,1.25,1.5,1.75,2,2.5,3,3.5,4,4.5,5];
const more=()=>magnify(levels.find(n=>n>zoom+.005)??5);
const less=()=>magnify(levels.slice().reverse().find(n=>n<zoom-.005)??.5);
click('minus',less);click('plus',more);click('zoom',()=>magnify(1));
let dragDepth=0;
const fileDrag=e=>e.dataTransfer?.types.includes('Files');
function hideDrop(){dragDepth=0;$('drop').hidden=true}
window.addEventListener('dragenter',e=>{if(fileDrag(e)){e.preventDefault();dragDepth++;$('drop').hidden=false}});
window.addEventListener('dragleave',()=>{if(--dragDepth<=0)hideDrop()});
window.addEventListener('dragover',e=>{if(fileDrag(e)){e.preventDefault();e.dataTransfer.dropEffect='copy'}});
window.addEventListener('drop',e=>{
  if(!fileDrag(e))return;
  e.preventDefault();hideDrop();const file=e.dataTransfer.files[0];
  if(file&&/\.webp$/i.test(file.name))openComic(null,file);
  else if(file)openComic(file);
});
window.addEventListener('blur',hideDrop);
document.addEventListener('keydown',e=>{
  if(opened()||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented)return;
  if(e.key==='Escape'){
    if(opening)cancelOpen();else if(focusMode())toggleFocus();else if(zoom!==1)magnify(1);
    return;
  }
  if(e.target===slider&&['Home','End','PageUp','PageDown'].includes(e.key))return;
  if(e.key===' '&&e.target.closest('button,a')&&e.target.matches(':focus-visible'))return;
  const key=e.key.toLowerCase();
  const handlers={
    arrowleft:()=>step(-dirSign()),arrowright:()=>step(dirSign()),
    pagedown:()=>step(1),pageup:()=>step(-1),' ':()=>step(e.shiftKey?-1:1),
    home:()=>navigate(0),end:()=>navigate(comic.count-1),'1':()=>layout(1),'2':()=>layout(2),
    m:mark,o:()=>$('file').click(),g:jump,t:()=>showThumbs(),f:toggleFull,
    '?':()=>show('help'),'+':more,'=':more,'-':less,'0':()=>magnify(1)
  };
  if(Object.hasOwn(handlers,key)&&comic){
    e.preventDefault();
    if(!e.repeat||['arrowleft','arrowright','pageup','pagedown','+','=','-'].includes(key))handlers[key]();
  }
});
function handleResize(){
  cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(()=>{
    if(!view)return;
    stopMotion();clearHover();
    if(indices(view.anchor).join()!=view.ids.join())refresh();
    else{fit();sync();idleCorner()}
  });
}
new ResizeObserver(handleResize).observe(stage);
applyPrefs();$('next').disabled=true;setupAddress();
display.init().then(()=>{
  if(view){clearHover();stopMotion();fit();sync();idleCorner()}
  else if(!opening)initialComic();
});
