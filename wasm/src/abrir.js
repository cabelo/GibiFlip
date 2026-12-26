// Inicia uma única leitura. Um clique em Abrir gibi, um novo arquivo arrastado
// ou Cancelar invalida a transferência pendente antes de trocar a edição.
const localReader=document.querySelector('meta[name="gibiflip-local"]')?.content==='1'
   && location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
const startPath=OrigemGibi.query(location.href);
let linkPending=startPath!==null;
const linkError=(message,picker=false)=>{
  $('sourceHeading').textContent=picker?'Escolha o arquivo no disco':'Não foi possível abrir o gibi';
  $('sourceText').textContent=message;
  $('retrySource').hidden=picker;
  $('selectSource').classList.toggle('primary',picker);
  $('issue').hidden=false;
  $('busy').hidden=true;
  $('missing').hidden=true;
  $('name').textContent='GibiFlip';
  $('format').hidden=true;
};
function clearSource(){
  linkPending=false;$('issue').hidden=true;
  if(OrigemGibi.query(location.href)!==null){
    try{history.replaceState(null,'',OrigemGibi.link(location.href,null))}catch{}
  }
}
async function initialComic(){
  if(!linkPending)return openComic();
  if(opening||comic)return;
  missingDemo(true);$('missing').hidden=true;$('issue').hidden=true;
  $('loading').textContent='Buscando o gibi…';$('busy').hidden=false;
  const controller=new AbortController();
  const job={close:()=>controller.abort()};
  opening=job;
  try{
    const source=OrigemGibi.resolve(startPath,location.href,localReader);
    if(source.kind==='pick'){
      opening=null;
      return linkError('Para abrir “'+source.name+'”, selecione o arquivo. Para abrir direto pelo caminho, inicie o servidor local incluído no projeto.',true);
    }
    $('name').textContent=source.name;
    const file=await OrigemGibi.download(source,controller,(done,total)=>{
      if(opening!==job)return;
      const size=(done/1048576).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
      $('loading').textContent='Recebendo '+size+' MiB'+(total?' · '+Math.min(100,Math.floor(100*done/total))+'%':'');
    });
    if(opening!==job)return;
    opening=null;
    return openComic(file,null,true);
  }catch(err){
    if(opening!==job)return;
    opening=null;controller.abort();
    linkError(err.message);
  }
}
function addressDialog(){
  $('addressValue').value=OrigemGibi.query(location.href)||'';
  $('addressMsg').textContent='';$('generated').hidden=true;show('address');
  $('addressValue').focus();
}
function addressURL(){
  const raw=$('addressValue').value.trim();
  try{
    OrigemGibi.resolve(raw,location.href,localReader);
    return OrigemGibi.link(location.href,raw);
  }catch(err){$('addressMsg').textContent=err.message;return null}
}
function setupAddress(){
  $('addressTip').textContent=localReader?
    'Use um arquivo da pasta configurada ou uma URL HTTPS. O caminho do disco só funciona neste computador.':
    location.protocol==='file:'?'Cole um link HTTPS direto. Para o disco, use Abrir gibi ou o servidor local do projeto.':
    'Use um caminho relativo ao leitor ou um link HTTPS direto. Outro domínio precisa permitir CORS.';
  click('addressBtn',addressDialog);click('editSource',addressDialog);
  click('retrySource',initialComic);
  click('selectSource',()=>$('file').click());
  click('demoSource',()=>openComic(null,selectedDemo));
  on('addressValue','input',()=>{$('addressMsg').textContent='';$('generated').hidden=true});
  on('addressForm','submit',event=>{
    event.preventDefault();
    const url=addressURL();
    if(url)location.assign(url);
  });
  click('copyAddress',async()=>{
    const url=addressURL();
    if(!url)return;
    try{
      await navigator.clipboard.writeText(url);
      $('addressMsg').textContent='Link do leitor copiado.';
    }catch{
      const out=$('generated');out.hidden=false;out.value=url;out.focus();out.select();
      $('addressMsg').textContent='Copie o link selecionado.';
    }
  });
  if(linkPending){
    missingDemo(true);$('missing').hidden=true;$('busy').hidden=false;$('loading').textContent='Preparando leitor…';
  }
}
