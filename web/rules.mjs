// Red is positive. Squares run left-to-right from the black back rank.
export const R=1, N=2, B=3, A=4, K=5, C=6, P=7;
export const red='·俥傌相仕帥炮兵', black='·車馬象士將砲卒';
export const glyph=p=>(p>0?red:black)[Math.abs(p)];
export const sideName=s=>s===1?'红方':'黑方';
export const file=i=>i%9, rank=i=>Math.floor(i/9);
export const square=i=>'abcdefghi'[file(i)]+(9-rank(i));
export const iccs=m=>square(m.from)+square(m.to);
export const start=()=>Int8Array.from([
 -1,-2,-3,-4,-5,-4,-3,-2,-1,
 0,0,0,0,0,0,0,0,0,
 0,-6,0,0,0,0,0,-6,0,
 -7,0,-7,0,-7,0,-7,0,-7,
 0,0,0,0,0,0,0,0,0,
 0,0,0,0,0,0,0,0,0,
 7,0,7,0,7,0,7,0,7,
 0,6,0,0,0,0,0,6,0,
 0,0,0,0,0,0,0,0,0,
 1,2,3,4,5,4,3,2,1
]);
export function fen(b,s) {
  let rows=[];
  for(let y=0;y<10;y++){
    let row='';
    for(const p of b.slice(9*y,9*y+9)) row+=(p>0?'1RNBAKCP':'1rnbakcp')[Math.abs(p)];
    rows.push(row.replace(/1+/g,t=>t.length));
  }
  return rows.join('/')+(s===1?' w':' b');
}
const lines=[[1,0],[-1,0],[0,1],[0,-1]], diag=[[1,1],[1,-1],[-1,1],[-1,-1]];
const inside=(x,y)=>x>=0&&x<9&&y>=0&&y<10;
const crossed=(y,s)=>s===1?y<5:y>4;
const palace=(x,y,s)=>x>=3&&x<=5&&(s===1?y>=7:y<=2);
const rays=[],horses=[],reverseHorses=Array.from({length:90},()=>[]);
for(let i=0;i<90;i++){
  const x=file(i),y=rank(i);
  rays[i]=lines.map(([a,d])=>{
    const ray=[];
    for(let u=x+a,v=y+d;inside(u,v);u+=a,v+=d)ray.push(v*9+u);
    return ray;
  });
  horses[i]=[];
  for(const [a,d] of lines)for(const turn of [-1,1]){
    const u=x+2*a+turn*d,v=y+2*d+turn*a,leg=i+9*d+a;
    if(inside(u,v)){
      horses[i].push([u+v*9,leg]);
      reverseHorses[u+v*9].push([i,leg]);
    }
  }
}
export function checked(b,s,k=b.indexOf(s*K)){
  if(k<0)return true;
  const x=file(k),y=rank(k);
  if(b[k-s*9]===-s*P)return true;
  if(crossed(y,-s)&&((x>0&&b[k-1]===-s*P)||(x<8&&b[k+1]===-s*P)))return true;
  for(const [i,leg] of reverseHorses[k])if(b[i]===-s*N&&!b[leg])return true;
  for(let a=0;a<4;a++){
    let screen=false;
    for(const j of rays[k][a]) {
      const p=b[j];
      if(!p)continue;
      if(screen){ if(p===-s*C)return true;break; }
      if(p===-s*R||(a>=2&&p===-s*K))return true;
      screen=true;
    }
  }
  return false;
}
export function moves(b,s,only=-1,captures=false){
  const king=b.indexOf(s*K),list=[];
  if(king<0)return list;
  for(let from=only<0?0:only;from<(only<0?90:only+1);from++){
    const p=b[from],t=p*s;
    if(t<=0)continue;
    const x=file(from),y=rank(from);
    function add(to){
      const take=b[to];
      if((captures&&!take)||s*take>0||take===-s*K)return;
      b[from]=0;b[to]=p;
      if(!checked(b,s,t===K?to:king))list.push({from,to,p,take});
      b[from]=p;b[to]=take;
    }
    if(t===R||t===C){
      for(const ray of rays[from]){
        let screen=false;
        for(const j of ray){
          if(!b[j]){ if(!screen&&!captures)add(j);continue; }
          if(t===R||screen){add(j);break;}
          screen=true;
        }
      }
    }else if(t===N){
      for(const [j,leg] of horses[from])if(!b[leg])add(j);
    }else if(t===P){
      if(inside(x,y-s))add(from-9*s);
      if(crossed(y,s)){if(x>0)add(from-1);if(x<8)add(from+1);}
    }else{
      const dist=t===B?2:1;
      for(const [a,d] of t===K?lines:diag){
        const u=x+dist*a,v=y+dist*d;
        if(!inside(u,v))continue;
        if(t===B ? !crossed(v,s)&&!b[from+a+9*d] : palace(u,v,s))add(u+9*v);
      }
    }
  }
  return list;
}
export function play(b,m){b[m.from]=0;b[m.to]=m.p;}
export function unplay(b,m){b[m.from]=m.p;b[m.to]=m.take;}
export function notation(b,m){
  const {from,to,p}=m,x=file(from),u=file(to),y=rank(from),v=rank(to),s=Math.sign(p);
  const num=n=>(s>0?'〇一二三四五六七八九':'０１２３４５６７８９')[n];
  const col=a=>num(s>0?9-a:a+1);
  const same=[];
  for(let j=x;j<90;j+=9)if(b[j]===p)same.push(j);
  if(s<0)same.reverse();
  const name=(s>0?'·车马相仕帅炮兵':'·车马象士将炮卒')[Math.abs(p)];
  let label=name+col(x);
  if(same.length>=2&&![A,B].includes(Math.abs(p))){
    const pos=same.indexOf(from);
    label=(same.length===2?'前后'[pos]:same.length===3?'前中后'[pos]:num(pos+1))+name;
  }
  return label+(v===y?'平':(y-v)*s>0?'进':'退')+(x===u?num(Math.abs(y-v)):col(u));
}
// Casual adjudication. A repeated perpetual check loses for the checking side.
export function outcome(b,s,history,legal=moves(b,s)){
  if(!legal.length)return {win:-s,why:checked(b,s)?'将死':'困毙'};
  if(!b.some(p=>[R,N,C,P].includes(Math.abs(p))))return {win:0,why:'双方无进攻子力'};
  const key=fen(b,s),indices=[];
  if(key===fen(start(),1))indices.push(0);
  history.forEach((m,i)=>{if(m.after===key)indices.push(i+1);});
  if(indices.length>=3){
    const cycle=history.slice(indices.at(-3));
    const allCheck=side=>cycle.filter(m=>m.p*side>0).every(m=>m.check);
    if(allCheck(1)!==allCheck(-1))return {win:allCheck(1)?-1:1,why:'单方长将判负'};
    return {win:0,why:'局面三次重复'};
  }
  if(history.length>=120&&!history.slice(-120).some(m=>m.take))return {win:0,why:'连续 60 回合未吃子'};
  return null;
}
