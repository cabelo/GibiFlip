// Descompactação local em um Worker descartável.
const order=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
const isPage=name=>/\.(?:jpe?g|jfif|png|gif|webp|bmp|avif)$/i.test(name)&&!/(^|[\\/])(?:\.|__MACOSX(?:[\\/]|$))/i.test(name);
const type=name=>'image/'+name.toLowerCase().split('.').pop().replace(/^(jpg|jfif)$/,'jpeg');
const abort=msg=>{throw Object.assign(new Error(msg),{notice:msg})};
const passwords='Este gibi pede uma senha. Abra uma cópia sem proteção.';
const maxRar=600*1024**2;
let pages=[],reader;
function add(name,size,locked,entry){
  if(locked)abort(passwords);
  if(pages.length>=6000)abort('Divida a edição em volumes de até 6.000 páginas.');
  if(!Number.isSafeInteger(size)||size<0||size>96*1024**2)abort('Uma imagem excede o limite de 96 MB por página.');
  pages.push({name,size,entry});
}
function sort(){
  if(!pages.length)abort('Nenhuma página encontrada. Use um gibi com imagens JPG, PNG, WebP, GIF, BMP ou AVIF.');
  pages.sort((a,b)=>order.compare(a.name,b.name));
}
async function openZip(file){
  Codecs.configure({useWebWorkers:false,maxWorkers:2});
  reader=new Codecs.ZipReader(new Codecs.BlobReader(file),{useWebWorkers:false});
  for await(const e of reader.getEntriesGenerator()){
    if(!e.directory&&isPage(e.filename))add(e.filename,e.uncompressedSize,e.encrypted,e);
  }
  sort();postMessage({kind:'ready',format:'CBZ',count:pages.length});
}
async function openRar(file){
  if(file.size>maxRar)abort('O limite para CBR é de 600 MB. Divida a edição ou use CBZ.');
  const wasmBinary=Uint8Array.from(atob('@@unrar@@'),ch=>ch.charCodeAt(0)).buffer;
  const rar=await Codecs.createExtractorFromData({wasmBinary,data:await file.arrayBuffer()});
  const {fileHeaders,arcHeader}=rar.getFileList();
  if(arcHeader.flags.volume)abort('O leitor precisa de um CBR em um só volume.');
  let total=0;
  for(const h of fileHeaders){
    if(h.flags.directory||!isPage(h.name))continue;
    total+=h.unpSize;
    if(total>maxRar)abort('As páginas do CBR ultrapassam o limite de 600 MB.');
    add(h.name,h.unpSize,h.flags.encrypted);
  }
  sort();
  const byName=new Map(pages.map((e,i)=>[e.name,i]));
  if(byName.size!==pages.length)abort('Há páginas com nomes duplicados neste CBR.');
  let current=0;
  for(const {fileHeader:f,extraction:data} of rar.extract({files:({name})=>byName.has(name)}).files){
    const index=byName.get(f.name);
    if(!data||pages[index].size!==data.byteLength)abort('Uma página do CBR está incompleta.');
    const blob=new Blob([data],{type:type(f.name)});
    postMessage({kind:'blob',index,blob,current:++current,total:pages.length});
    delete rar.dataFiles[rar.getExtractedFileName(f.name)];
  }
  if(current!==pages.length)abort('O CBR está incompleto.');
  postMessage({kind:'ready',format:'CBR',count:pages.length});
}
self.onmessage=async ({data:{file,index}})=>{
  try{
    if(file){
      const sig=new Uint8Array(await file.slice(0,7).arrayBuffer());
      if(sig[0]===80&&sig[1]===75)await openZip(file);
      else if([82,97,114,33,26,7].every((n,i)=>sig[i]===n))await openRar(file);
      else abort('Formato não reconhecido. Selecione um CBR (RAR) ou CBZ (ZIP).');
    }else{
      const page=pages[index];
      const blob=await page.entry.getData(new Codecs.BlobWriter(type(page.name)),{checkSignature:true,useWebWorkers:false});
      if(blob.size!==page.size)abort('A imagem está incompleta.');
      postMessage({kind:'page',index,blob});
    }
  }catch(error){
    const notice=error.notice||(/password|encrypted/i.test(error.reason+' '+error.message)?passwords:'Não foi possível abrir o gibi. Confira se o arquivo está completo e sem senha.');
    postMessage({kind:'error',index,notice});
  }
};
