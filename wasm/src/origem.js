// Abre o gibi indicado na URL. Código compartilhado pelas edições HTML e WASM.
const OrigemGibi=(()=>{
  const keys=['gibi','file','url','path'];
  const sizeLimit=1024**3;
  class Falha extends Error {}
  function query(page){
    const params=new URL(page).searchParams;
    for(const k of keys)if(params.has(k))return params.get(k).trim();
    return null;
  }
  function link(page,value){
    const u=new URL(page);
    for(const k of keys)u.searchParams.delete(k);
    u.hash='';
    if(value!=null)u.searchParams.set('gibi',value);
    return u.href;
  }
  function filename(path,escaped=false){
    let name=path.split(/[\\/]/).pop();
    if(escaped)try{name=decodeURIComponent(name)}catch{}
    return (name||'Gibi').replace(/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'_').slice(-240);
  }
  function resolve(value,page,localServer=false){
    const base=new URL(page),raw=String(value??'').trim();
    if(!raw)throw new Falha('Informe o endereço do CBR ou CBZ no parâmetro ?gibi=.');
    if(/[\x00-\x1f\x7f]/.test(raw)||/^[\\/]{2}/.test(raw))throw new Falha('Use um caminho simples ou um endereço HTTPS completo.');
    const win=/^[a-z]:[\\/]/i.test(raw);
    const fileURI=/^file:/i.test(raw);
    const scheme=/^[a-z][a-z\d+.-]*:/i.test(raw);
    const disk=win||fileURI||!scheme&&(localServer||base.protocol==='file:');
    if(disk){
      let path=raw;
      if(fileURI){
        let parsed;
        try{parsed=new URL(raw);path=decodeURIComponent(parsed.pathname)}
        catch{throw new Falha('O caminho file:// está incompleto ou inválido.')}
        if(parsed.hostname)throw new Falha('Escolha um arquivo local na pasta dos gibis.');
        if(/^\/[a-z]:\//i.test(path))path=path.slice(1);
      }
      const name=filename(path);
      if(!localServer)return {kind:'pick',name};
      const target=new URL('/_gibi',base);
      target.searchParams.set('caminho',path);
      return {kind:'disk',name,url:target.href,external:false};
    }
    if(scheme&&!/^https?:\/\//i.test(raw))throw new Falha('O endereço deve usar HTTPS ou um caminho de arquivo.');
    if(raw.includes('\\'))throw new Falha('Use barras normais no endereço web.');
    let url;
    try{url=new URL(raw,base)}catch{throw new Falha('O endereço do gibi é inválido.')}
    const external=url.origin!==base.origin;
    if(url.protocol!=='https:'&&!(url.protocol==='http:'&&!external))
      throw new Falha('Use HTTPS para abrir um gibi de outro servidor.');
    if(url.username||url.password)throw new Falha('Remova o usuário e a senha do endereço.');
    url.hash='';
    return {kind:'web',url:url.href,external,name:filename(url.pathname,true)};
  }
  const networkError=source=>source.external
      ?'Falha na conexão. Verifique o link direto e se o servidor autoriza a leitura por CORS.'
      :'Não foi possível acessar o arquivo. Confira o caminho e se o servidor está em execução.';
  async function download(source,controller,onProgress=()=>{}){
    const {signal}=controller;
    let timer,timedOut=false;
    const watch=()=>{clearTimeout(timer);timer=setTimeout(()=>{timedOut=true;controller.abort()},90000)};
    const failSize=()=>{throw new Falha('O gibi ultrapassa 1 GiB. Use Abrir gibi para selecionar uma cópia local.')};
    try{
      watch();
      const response=await fetch(source.url,{
        method:'GET',signal,mode:'cors',credentials:source.external?'omit':'same-origin',
        referrerPolicy:'no-referrer',redirect:source.kind==='disk'?'error':'follow'
      });
      if(!response.ok){
        if(response.status===404)throw new Falha(source.kind==='disk'?
          'Arquivo não encontrado na pasta de gibis. Confira o nome e a opção --pasta.':
          'Arquivo não encontrado (HTTP 404). Confira o caminho. Para um arquivo do disco, use o servidor local.');
        if(response.status===401||response.status===403)throw new Falha('Acesso negado (HTTP '+response.status+'). Verifique as permissões ou selecione uma cópia local.');
        throw new Falha('O servidor respondeu com HTTP '+response.status+'. Verifique o endereço do gibi.');
      }
      if(response.url){
        const final=new URL(response.url),initial=new URL(source.url);
        if(final.protocol!=='https:'&&final.origin!==initial.origin)throw new Falha('O redirecionamento do arquivo exige HTTPS.');
      }
      const total=Number(response.headers.get('Content-Length'))||0;
      if(total>sizeLimit)failSize();
      if(/^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(response.headers.get('Content-Type')||'')){
        throw new Falha('O endereço devolveu uma página HTML. Use o link direto para o CBR ou CBZ.');
      }
      let blob;
      if(response.body&&typeof TransformStream==='function'){
        let received=0,last=-1;
        const meter=new TransformStream({transform(chunk,ctrl){
          watch();received+=chunk.byteLength;
          if(received>sizeLimit)failSize();
          if(received-last>=256*1024||last<0||received===total){
            onProgress(received,total);last=received;
          }
          ctrl.enqueue(chunk);
        }});
        blob=await new Response(response.body.pipeThrough(meter,{signal})).blob();
      }else blob=await response.blob();
      if(signal.aborted)throw new Falha('Abertura cancelada.');
      if(!blob.size)throw new Falha('O arquivo recebido está vazio.');
      if(blob.size>sizeLimit)failSize();
      const bytes=new Uint8Array(await blob.slice(0,7).arrayBuffer());
      const cbz=bytes[0]===80&&bytes[1]===75;
      const cbr=[82,97,114,33,26,7].every((x,i)=>bytes[i]===x);
      if(!cbz&&!cbr)throw new Falha('O conteúdo recebido não é um CBR ou CBZ. Confira se o link leva ao arquivo.');
      const name=/\.(?:cb[rz]|rar|zip)$/i.test(source.name)?source.name:source.name+(cbr?'.cbr':'.cbz');
      return new File([blob],name,{type:cbr?'application/vnd.rar':'application/zip',
        lastModified:Date.parse(response.headers.get('Last-Modified'))||0});
    }catch(error){
      if(timedOut)throw new Falha('A transferência parou por 90 segundos. Tente novamente.');
      if(error instanceof Falha)throw error;
      if(signal.aborted)throw new Falha('Abertura cancelada.');
      throw new Falha(networkError(source));
    }finally{clearTimeout(timer)}
  }
  return {query,link,resolve,download};
})();
