'use strict';
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function surface(w,h){
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;
}
function gradient(g,x,y,X,Y,stops){
  const fill=g.createLinearGradient(x,y,X,Y);
  for(const [pos,color] of stops)fill.addColorStop(pos,color);
  return fill;
}
function paintPage(g,page,x,y,w,h){
  g.fillStyle='#f5ecdb';g.fillRect(x,y,w,h);
  if(!page)return;
  if(page.broken){
    g.fillStyle='#625c52';g.font='600 '+Math.max(12,Math.floor(w/24))+'px DM, sans-serif';
    g.textAlign='center';g.fillText('Página indisponível',x+w/2,y+h/2,w*.86);return;
  }
  const scale=Math.min(w/page.w,h/page.h);
  const dw=page.w*scale,dh=page.h*scale;
  g.drawImage(page.img,page.x,page.y??0,page.w,page.h,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}
function renderPaper(canvas,pages){
  const g=canvas.getContext('2d'),w=canvas.width/pages.length,h=canvas.height;
  g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  pages.forEach((p,i)=>paintPage(g,p,i*w,0,w,h));
  if(pages.length===2){
    const fold=(d,stops)=>{
      g.fillStyle=gradient(g,w,0,w+w*d,0,stops);
      g.fillRect(d>0?w:0,0,w,h);
    };
    fold(-1,[[0,'#100904b8'],[.005,'#190f067f'],[.026,'#21140845'],[.064,'#25170917'],[.13,'#2c200700'],[.84,'#201a0e00'],[.99,'#24190607'],[1,'#30200824']]);
    fold(1,[[0,'#100904ae'],[.006,'#190e057e'],[.024,'#25170743'],[.055,'#25170919'],[.12,'#20120700'],[.9,'#201a0e00'],[.99,'#21150407'],[1,'#30200822']]);
    g.fillStyle=gradient(g,0,0,2*w,0,[[0,'#fffff100'],[.424,'#fffdeb00'],[.464,'#fff6d90d'],[.487,'#fff6d900'],[.51,'#fff6d900'],[.546,'#fff6d90a'],[.59,'#fffff100'],[1,'#fffff100']]);
    g.fillRect(0,0,w*2,h);
    g.fillStyle='#28170755';g.fillRect(w-.5,0,1,h);
  }else{
    g.fillStyle=gradient(g,0,0,w,0,[[0,'#140b0138'],[.022,'#20170d09'],[.055,'#21170900'],[.98,'#21170900'],[1,'#21170916']]);g.fillRect(0,0,w,h);
  }
}
function trace(g,pts){
  g.beginPath();g.moveTo(...pts[0]);
  for(let j=1;j<pts.length;j++)g.lineTo(...pts[j]);
  g.closePath();
}
// Recorte do papel por uma reta móvel.
function liftedRect(w,h,distance){
  const rect=[[0,0],[w,0],[w,h],[0,h]],out=[];
  for(let i=0;i<4;i++){
    const a=rect[i],b=rect[(i+1)%4],u=distance(a),v=distance(b);
    if(u>=0)out.push(a);
    if((u<0)!==(v<0))out.push([a[0]+(b[0]-a[0])*u/(u-v),a[1]+(b[1]-a[1])*u/(u-v)]);
  }
  return out;
}
class PaperCurl{
  constructor(overlay,source,destination,columns,dir){
    this.el=overlay;this.from=source;this.to=destination;this.cols=columns;this.dir=dir;
    this.w=destination.width/columns;this.h=destination.height;
    overlay.width=Math.round(destination.width*1.5);overlay.height=Math.round(this.h*1.5);
    this.g=overlay.getContext('2d');
  }
  reset(){this.el.width=this.el.height=1}
  frame(progress,pickup){
    const {g,w,h,cols,dir,to,from}=this,full=cols*w;
    g.clearRect(0,0,this.el.width,this.el.height);
    if(progress<=0)return;
    const t=clamp(progress,0,1),rise=Math.sin(t*Math.PI);
    const tilt=clamp(pickup,-1,1);
    const span=(.76+1.07*Math.exp(-26*t))*(1-t)*tilt;
    const slope=span*w/h,nx=1/Math.hypot(1,slope),ny=slope*nx;
    const edge=w*(1-t)*(1-.34*rise*Math.abs(tilt));
    const line=edge*nx+(ny>0?h*ny:0);
    const dist=([x,y])=>x*nx+y*ny-line;
    const poly=liftedRect(w,h,dist);
    if(poly.length<3)return;
    const reach=Math.max(...poly.map(dist)),r=Math.min(reach*.24,w*.054*Math.pow(rise,.62));
    const normal=(u,stops)=>gradient(g,nx*line,ny*line,nx*(line+u),ny*(line+u),stops);
    const corner=(x,y)=>{
      const q=dist([x,y]),m=q+Math.hypot(q,r)-r;
      return [x-nx*m,y-ny*m];
    };
    const outline=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      const steps=Math.abs(dist(a)-dist(b))>r*.5?20:1;
      for(let j=0;j<steps;j++)outline.push(corner(a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps));
    }
    g.save();
    g.translate((this.el.width-full)/2+(dir===1?full-w:w),(this.el.height-h)/2);
    g.scale(dir,1);
    if(cols===1){g.beginPath();g.rect(0,0,w,h);g.clip()}
    // Sombra sobre a página que aparece sob a dobra.
    g.save();trace(g,poly);g.clip();
    if(dir===1)g.drawImage(to,-full+w,0);
    else{g.save();g.scale(-1,1);g.drawImage(to,-w,0);g.restore()}
    const falloff=Math.min(w*.28,Math.max(1,r*5));
    g.globalAlpha=Math.min(1,(1-t)*10);
    g.fillStyle=normal(falloff,[[0,'#0e0805ba'],[.13,'#140a057d'],[.44,'#130b0536'],[1,'#130a0400']]);g.fillRect(0,0,w,h);g.restore();
    g.save();trace(g,outline);
    g.shadowOffsetX=-nx*r*.6*dir;g.shadowOffsetY=r*.56;
    g.shadowBlur=Math.max(1,r*1.32);g.shadowColor='rgba(7,4,2,'+Math.min(.56,r*.2)+')';
    g.fillStyle='#f1e4cc';g.fill();g.restore();
    g.save();trace(g,outline);g.clip();
    if(cols===1)g.globalAlpha=.14;
    // A textura do verso é comprimida em faixas normais à dobra.
    const pixels=(a,b)=>{
      const m=1+a,d=m*line-b;
      g.transform(1-m*nx*nx,-m*nx*ny,-m*nx*ny,1-m*ny*ny,d*nx,d*ny);
      if(cols===1){
        if(dir===-1){g.translate(w,0);g.scale(-1,1)}
        g.drawImage(from,0,0,w,h);
      }else if(dir===1){
        g.translate(w,0);g.scale(-1,1);g.drawImage(to,0,0);
      }else g.drawImage(to,-w,0);
    };
    const limit=Math.min(reach,r*3.2),project=q=>Math.hypot(q,r)-r;
    g.save();pixels(1,project(limit)-limit);g.restore();
    if(r>1.2){
      const slices=7;
      for(let i=0;i<slices;i++){
        const q0=limit*i/slices,q1=limit*(i+1)/slices,v0=project(q0),v1=project(q1);
        const a=(v1-v0)/(q1-q0),b=v0-a*q0;
        g.save();g.beginPath();
        const L=w+h;
        for(const [v,z] of [[v0-.5,-L],[v1+.5,-L],[v1+.5,L],[v0-.5,L]]){
          g.lineTo(nx*(line-v)-ny*z,ny*(line-v)+nx*z);
        }
        g.closePath();g.clip();pixels(a,b);g.restore();
      }
    }
    g.globalAlpha=Math.min(1,r*.48);
    g.fillStyle=normal(-Math.max(1,r*5),[[0,'#150d08ac'],[.032,'#1c130c66'],[.106,'#3a20112b'],[.23,'#fffff452'],[.35,'#fffbeb29'],[.6,'#fffcee00'],[1,'#21190f04']]);
    g.fillRect(-full,-h,full*2,3*h);
    g.restore();g.globalAlpha=Math.min(.75,r*.3);
    trace(g,outline);g.strokeStyle='#fff9e7aa';g.lineWidth=1;g.stroke();g.restore();
  }
}
