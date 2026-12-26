// node build.mjs [exportação offline opcional]
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const read=(path,e='utf8')=>readFileSync('src/'+path,e),embed=path=>read(path,'base64');
const worker=read('vendor/codecs.js')+'\n'+read('archive-worker.js').replace('@@unrar@@',embed('vendor/unrar.wasm'));
const values={
 address:read('origem.html'), image:'Cabelo.webp',
 css:read('styles.css').replace('@@dm@@',embed('fonts/dm.woff2')).replace('@@logo@@',embed('fonts/title.woff2'))+'\n'+read('origem.css'),
 js:['flip.js','origem.js','abrir.js','reader.js'].map(f=>read(f)).join('\n;\n'),
 worker:worker.replace(/<\/script/gi,'<\\/script'),
 license:read('vendor/licenses.txt').replaceAll('&','&amp;').replaceAll('<','&lt;')
};
const compose=image=>read('shell.html').replace(/@@(\w+)@@/g,(_,k)=>k==='image'?image:values[k]);
const html=compose('Cabelo.webp');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/index.html',html);
copyFileSync('src/art/Cabelo.webp','dist/Cabelo.webp');
{
 const clean=content=>content.replace(/<a id="save".*?<\/a>/,'').replace('<head>',"<head>\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src 'self' file: blob: data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'self' https:\">");
 const offline=clean(html);
 if(process.argv[2])writeFileSync(process.argv[2],clean(compose('data:image/webp;base64,'+embed('art/Cabelo.webp'))));
 const tmp=mkdtempSync(join(tmpdir(),'gibiflip-export-'));
 try{
   writeFileSync(join(tmp,'GibiFlip.html'),offline);
   copyFileSync('dist/Cabelo.webp',join(tmp,'Cabelo.webp'));
   execFileSync('zip',['-q','-X','-6','GibiFlip-Cabelo.zip','GibiFlip.html','Cabelo.webp'],{cwd:tmp});
   copyFileSync(join(tmp,'GibiFlip-Cabelo.zip'),'dist/GibiFlip-Cabelo.zip');
 }finally{rmSync(tmp,{recursive:true,force:true})}
}
console.log('OK',Buffer.byteLength(html));
