// Execute com "make". Todos os recursos usados pelo leitor são locais.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(dirname(fileURLToPath(import.meta.url)));
const shared=existsSync('src/flip.js')?'src':'../src';
const read=(path,encoding='utf8')=>readFileSync(path,encoding);
const common=(file,encoding)=>read(shared+'/'+file,encoding);
const as64=file=>common(file,'base64');
const protect=script=>script.replace(/<\/script/gi,'<\\/script');
const worker=common('vendor/codecs.js')+'\n'+common('archive-worker.js').replace('@@unrar@@',as64('vendor/unrar.wasm'));
const wasm64=read('build/gibiflip.wasm','base64');
const template=read('src/shell.html');
const license=common('vendor/licenses.txt')+'\n\n'+read('EMSCRIPTEN-LICENSE.txt');
const values={
  address:common('origem.html'),
  css:read('src/styles.css').replace('@@dm@@',as64('fonts/dm.woff2')).replace('@@logo@@',as64('fonts/title.woff2'))+'\n'+common('origem.css'),
  js:protect([read('build/gibiflip.js'),common('flip.js'),read('src/bridge.js'),common('origem.js'),common('abrir.js'),read('src/reader.js')].join('\n;\n')),
  worker:protect(worker),
  license:license.replaceAll('&','&amp;').replaceAll('<','&lt;')
};
function compose(image,native=''){
  const fields={...values,image,native};
  return template.replace(/@@(\w+)@@/g,(_,k)=>{
    if(typeof fields[k]!=='string')throw Error('Campo ausente no modelo HTML '+k);
    return fields[k];
  });
}
const web='build/web';
const headline=
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' blob: data:; font-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\' \'unsafe-eval\' blob:; worker-src blob:; connect-src \'self\' https:">';
const portable=compose('data:image/webp;base64,'+as64('art/Cabelo.webp'),
  '<script id="native-bytes" type="application/octet-stream">'+wasm64+'</script>')
  .replace(/<a id="save".*?<\/a>/,'').replace('<head>','<head>\n'+headline);
function install(out,image){
  mkdirSync(out,{recursive:true});
  writeFileSync(out+'/index.html',compose(image));
  copyFileSync('build/gibiflip.wasm',out+'/gibiflip.wasm');
  writeFileSync(out+'/GibiFlip-WASM.html',portable);
}
install(web,'Cabelo.webp');
copyFileSync(shared+'/art/Cabelo.webp',web+'/Cabelo.webp');
// A publicação ao lado da edição clássica utiliza a mesma imagem da HQ.
if(process.argv.includes('--site')) {
  if(!existsSync('../dist/Cabelo.webp'))throw Error('Falta a HQ da edição clássica.');
  install('../dist/wasm','../Cabelo.webp');
}
console.log('Leitor pronto em build/web. A edição portátil ocupa '+(Buffer.byteLength(portable)/1048576).toFixed(2)+' MiB.');
