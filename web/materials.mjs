import {glyph} from './rules.mjs';
export function surface(w,h=w){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}
const tau=Math.PI*2;
function grain(c,rgb,strength,seed){
  const {width:w,height:h}=c.canvas,im=c.createImageData(w,h);
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const noise=Array.from({length:h+600},()=>rand()-.5);
  const mix=v=>noise[v|0]*(1-v%1)+noise[(v|0)+1]*(v%1);
  const sine=Float32Array.from({length:1024},(_,i)=>Math.sin(i*tau/1024));
  const wave=t=>sine[(t*163)&1023];
  for(let y=0,k=0;y<h;y++){
    for(let x=0;x<w;x++){
      const xx=x/w,yy=y/h;
      const section=yy+.012*wave(xx*5+yy*10)+.004*wave(xx*14-yy*17)+.003*wave(xx*4+yy*61);
      const v=section*h+110+wave(x*.035+y*.025)*.42;
      const z=(mix(v)*16+mix(v*.24)*12+mix(v*.045)*11+mix(v*.013)*13+
        wave(v*.058+2*wave(v*.027))*3+(rand()-.5)*10)*strength;
      im.data[k++]=rgb[0]+z;im.data[k++]=rgb[1]+z*.87;im.data[k++]=rgb[2]+z*.72;im.data[k++]=255;
    }
  }
  c.putImageData(im,0,0);
}
export function timber(rgb,strength=1){
  const c=surface(1024);grain(c,rgb,strength,6427);return c.canvas;
}
export function face(piece){
  const c=surface(384),red=piece>0;
  grain(c,[246,218,165],.63,378+Math.abs(piece));
  c.translate(192,192);
  const ink=red?'#a21c0c':'#192022';
  const shade=c.createRadialGradient(-45,-64,15,0,0,190);
  shade.addColorStop(0,'#fff9da88');shade.addColorStop(.76,'#fff3dd26');shade.addColorStop(1,'#98541c55');
  c.fillStyle=shade;c.fillRect(-192,-192,384,384);
  for(const [r,l] of [[160,8],[174,2.4]]){
    c.beginPath();c.arc(0,2,r,0,tau);c.strokeStyle='#fff4cc';c.lineWidth=l+1;c.stroke();
    c.beginPath();c.arc(0,0,r,0,tau);c.strokeStyle=ink;c.lineWidth=l;c.stroke();
  }
  c.font='bold 268px KaiTi, STKaiti, "Kaiti SC", serif';
  const t=glyph(piece),met=c.measureText(t);
  const x=(met.actualBoundingBoxLeft-met.actualBoundingBoxRight)/2,y=(met.actualBoundingBoxAscent-met.actualBoundingBoxDescent)/2;
  c.fillStyle='#fff8d6';c.fillText(t,x+2,y+3);
  c.fillStyle=red?'#591005':'#160e07';c.fillText(t,x-1,y-2);
  c.fillStyle=ink;c.fillText(t,x,y);
  return c.canvas;
}
export const W=9.34,H=10.34;
export function boardMap(){
  const c=surface(1868,2068);
  grain(c,[222,166,99],1,812);
  c.translate(934,1034);c.scale(200,200);
  const shade=c.createRadialGradient(-1,-1,1,0,0,7);
  shade.addColorStop(0,'#fff2c33c');shade.addColorStop(1,'#85330748');
  c.fillStyle=shade;c.fillRect(-W/2,-H/2,W,H);
  for(let a=0;a<26;a++){
    c.lineWidth=.006;c.strokeStyle='rgba(65,23,3,'+(.13*(1-a/26))+')';
    c.strokeRect(-W/2+a*.005,-H/2+a*.005,W-a*.01,H-a*.01);
  }
  const grid=new Path2D();
  const line=(a,b,d,e)=>{grid.moveTo(a,b);grid.lineTo(d,e);};
  grid.rect(-4,-4.5,8,9);
  for(let y=1;y<9;y++)line(-4,y-4.5,4,y-4.5);
  for(let x=-3;x<=3;x++){line(x,-4.5,x,-.5);line(x,.5,x,4.5);}
  for(const s of [1,-1]){
    line(-1,4.5*s,1,2.5*s);line(1,4.5*s,-1,2.5*s);
    for(const [x,y] of [[-3,2.5],[3,2.5],...[-4,-2,0,2,4].map(x=>[x,1.5])]){
      for(const a of [-1,1])for(const b of [-1,1]){
        if(Math.abs(x+.2*a)>4)continue;
        grid.moveTo(x+.074*a,y*s+.218*b);grid.lineTo(x+.074*a,y*s+.074*b);grid.lineTo(x+.218*a,y*s+.074*b);
      }
    }
  }
  c.lineWidth=.021;
  c.translate(.005,.009);c.strokeStyle='#f3cf8f';c.stroke(grid);c.translate(-.005,-.009);
  c.strokeStyle='#572808';c.stroke(grid);
  c.lineWidth=.038;c.strokeRect(-4.09,-4.59,8.18,9.18);
  c.lineWidth=.011;c.strokeRect(-4.15,-4.65,8.30,9.30);
  for(const sx of [-1,1])for(const sy of [-1,1]){
    c.save();c.scale(sx,sy);c.translate(4.51,5.01);
    c.lineWidth=.022;
    c.beginPath();c.moveTo(-.39,0);c.lineTo(0,0);c.lineTo(0,-.73);c.stroke();
    c.strokeRect(-.22,-.22,.15,.15);c.strokeRect(-.32,-.32,.18,.18);
    c.restore();
  }
  c.textAlign='center';c.textBaseline='middle';
  c.fillStyle='#51280f';
  for(const [x,t] of [[-2.55,'楚'],[-1.49,'河'],[1.49,'汉'],[2.55,'界']]){
    c.save();c.scale(.01,.01);c.font='74px STXingkai, KaiTi, serif';
    c.fillText(t,x*100,3);c.restore();
  }
  return c.canvas;
}
export function softShadow(){
  const c=surface(128),g=c.createRadialGradient(64,64,5,64,64,64);
  g.addColorStop(0,'#180900ed');g.addColorStop(.63,'#1b0900be');g.addColorStop(.79,'#18090057');g.addColorStop(1,'#18090000');
  c.fillStyle=g;c.fillRect(0,0,128,128);return c.canvas;
}
