import {moves,play,unplay,checked,rank,file,iccs,fen} from './rules.mjs';

const value=[0,940,435,207,210,30000,468,95];
const table=Array.from({length:8},(_,t)=>Array.from({length:90},(_,i)=>{
  const y=rank(i),mid=4-Math.abs(file(i)-4);
  const adv=9-y;
  return value[t]+[0,mid*5+Math.min(6,adv)*4,
    mid*10+Math.min(adv,8-adv)*9,mid*3,0,
    (y===9?0:-36)+(mid===4?10:0),
    mid*5+(y>=5&&y<=7?15:0),
    (y<5?80+mid*14:mid*4)+Math.min(7,adv)*6-(y===0?56:0)][t];
}));
function evaluate(b,s){
  let result=0;
  for(let i=0;i<90;i++){
    const p=b[i];
    if(p)result+=p>0?table[p][i]:-table[-p][89-i];
  }
  return result*s;
}
const mate=90000,halt=Symbol();
const openings=['b2e2','h2e2','b0c2','h0g2','c3c4','g3g4','c0e2','g0e2'];
export function search(board,side,level=1,previous=[]){
  const b=Int8Array.from(board),root=moves(b,side);
  if(!root.length)return null;
  const rand=a=>a[Math.floor(Math.random()*a.length)];
  if(previous.length===0&&side===1){
    const book=root.filter(m=>openings.includes(iccs(m)));
    if(book.length)return rand(book);
  }
  const end=performance.now()+[180,700,2200][level];
  const history=new Int32Array(8100);
  let nodes=0,best=root[0];
  function negamax(s,d,alpha,beta,ply,quiet){
    if((++nodes&255)===0&&performance.now()>end)throw halt;
    const check=checked(b,s);
    if(d<=0&&!check){
      const score=evaluate(b,s);
      if(score>=beta||quiet<=0)return score;
      if(score>alpha)alpha=score;
    }
    if(ply>=14)return evaluate(b,s);
    const list=moves(b,s,-1,d<=0&&!check);
    if(!list.length)return d<=0&&!check?alpha:-mate+ply;
    for(const m of list)m.order=m.take?100000+10*value[Math.abs(m.take)]-value[Math.abs(m.p)]:history[m.from*90+m.to];
    list.sort((a,c)=>c.order-a.order);
    for(const m of list){
      play(b,m);
      const score=-negamax(-s,d-1,-beta,-alpha,ply+1,quiet-(d<=0?1:0));
      unplay(b,m);
      if(score>=beta){
        if(!m.take&&d>0)history[m.from*90+m.to]+=d*d;
        return score;
      }
      if(score>alpha)alpha=score;
    }
    return alpha;
  }
  for(const m of root){
    play(b,m);
    const key=fen(b,-side);
    m.penalty=previous.includes(key)?105:0;
    m.order=value[Math.abs(m.take)]+Math.random()*12;
    unplay(b,m);
  }
  for(let d=1;d<=[2,5,8][level];d++){
    let score=-Infinity,pick=best;
    root.sort((a,c)=>c.order-a.order);
    try {
      for(const m of root){
        play(b,m);
        const jitter=(Math.random()-.5)*[145,18,6][level]-m.penalty;
        const result=-negamax(-side,d-1,-Infinity,-score+jitter,1,[1,3,5][level])+jitter;
        unplay(b,m);
        m.order=result;
        if(result>score){score=result;pick=m;}
      }
      best=pick;
      if(score>mate-100)break;
    } catch(e){if(e!==halt)throw e;break;}
  }
  return best;
}
