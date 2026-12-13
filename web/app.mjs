import {start,play,fen,iccs,notation,moves,checked,outcome,sideName,K} from './rules.mjs';
import {createScene} from './scene.mjs';
import {landscape} from './landscape.mjs';
import {initSharing,friendMove,publish,finished,balance} from './share.mjs';
import {$,label,sound,icon} from './ui.mjs';
import {initSettings,initial,names,levels,title,isCloud,call,confirmAction} from './models.mjs';

let cfg=initial(),b=start(),s=1,hist=[],cursor=0,legal=moves(b,s),selected=-1,hint=null,over=null;
let paused=false,busy='',notice='',used=0,tokens=0,serial=0,abort,worker,timer,toastTime,view=0;
let scene,online=null;
const waiting=()=>!!online&&online.side!==s;
const review=()=>cursor<hist.length;
const human=()=>!waiting()&&cfg[s].kind==='human';
const automatic=()=>cfg[1].kind!=='human'&&cfg[-1].kind!=='human';
const moving=()=>busy==='moving';
const enabled=()=>!over&&!review()&&!paused&&!busy;
const cloud=()=>isCloud(cfg[1])||isCloud(cfg[-1]);
const result=()=>over.interrupted?'联机已结束':over.win?sideName(over.win)+'胜 · '+over.why:'和棋 · '+over.why;
function toast(t,ms=1400){
  clearTimeout(toastTime);$('toast').hidden=false;$('toast').textContent=t;
  toastTime=setTimeout(()=>$('toast').hidden=true,ms);
}
function draw(){
  scene.sync({b,selected,available:legal.filter(m=>m.from===selected),last:hist[cursor-1],hint,check:checked(b,s)?b.indexOf(s*K):-1});
}
function controls(){
  const mode=automatic()?(cloud()?'模型对弈':'电脑对弈'):cfg[1].kind===cfg[-1].kind?'双人对弈':'人机对弈';
  document.body.classList.toggle('linked',!!online);
  $('mode').textContent=cfg.link?'好友联机':mode;
  for(const side of [1,-1]){
    const row=$(side===1?'red':'black'),p=cfg[side],active=side===s&&(!over||review());
    row.classList.toggle('active',active);
    row.querySelector('b').textContent=p.kind==='human'&&cfg[-side].kind!=='human'?'我':names[p.kind];
    if(cfg.link)row.querySelector('b').textContent=p.remote?'好友':p.kind==='human'?'我':p.kind==='friend'?'共享模型':names[p.kind];
    const sub=p.remote?p.model:p.kind==='human'?(side===1?'先手':'后手'):isCloud(p)?p.model:levels[p.model];
    row.querySelector('small').textContent=sideName(side)+' · '+sub;
    row.title=cfg.link?sub:title(p)+'，点击更换棋手';
    row.querySelector('.turn').textContent=active&&!review()&&!paused?(busy==='ai'?'思考中':'行棋'):'';
  }
  $('round').textContent='第 '+(Math.floor(cursor/2)+1)+' 回合';
  $('status').textContent=review()?'复盘中':over?result():paused?'已暂停':busy==='hint'?'计算提示中…':
    moving()?'落子中…':waiting()?'等待好友行棋':busy==='ai'?names[cfg[s].kind]+' 思考中…':checked(b,s)?sideName(s)+'被将军':cfg[-s].kind==='human'?sideName(s)+'行棋':'轮到你了';
  $('meter').textContent=cfg[1].kind==='friend'||cfg[-1].kind==='friend'?balance()||'共享已断开':cloud()||used?'API '+used+' / '+cfg.limit:'';
  $('meter').title='成功返回的总用量 '+tokens+' tokens';
  $('notice').hidden=!notice;$('notice').textContent=notice;
  $('undo').disabled=!!cfg.link||moving()||review()||!hist.length||(cfg[1].kind!=='human'&&cfg[-1].kind==='human'&&hist.length<2);
  $('hint').disabled=!enabled()||!human();
  $('pause').disabled=moving()||!!over&&!review();
  label('pause',paused||review()?'play':'pause',review()?'返回':paused?'继续':'暂停');
  $('resign').disabled=moving()||!!over||review()||automatic();
  for(const id of ['home','prev'])$(id).disabled=!cursor||moving();
  for(const id of ['next','end'])$(id).disabled=!review()||moving();
  for(const id of ['new','black','red','settings','help','friends'])$(id).disabled=moving();
  if(online){
    for(const id of ['home','prev','next','end','new','black','red','settings','undo','resign'])$(id).disabled=true;
    $('pause').disabled=moving()||waiting();
  }
  $('flip').disabled=moving();
  $('step').textContent=cursor+' / '+hist.length;
  $('save').disabled=!hist.length;
}
function record(){
  const el=$('history');
  el.replaceChildren();
  if(!hist.length){
    el.innerHTML='<div class="empty">'+icon('empty')+'<span>红方先行，落子后记录棋谱</span></div>';
    return;
  }
  let row;
  hist.forEach((m,i)=>{
    if(!(i%2)){
      row=document.createElement('div');row.className='ply';
      const no=document.createElement('span');no.textContent=i/2+1+'.';row.append(no);el.append(row);
    }
    const btn=document.createElement('button');btn.textContent=m.text+(m.check?' +':'');
    btn.title=m.who+' · '+iccs(m);btn.classList.toggle('now',cursor===i+1);
    btn.onclick=()=>go(i+1);btn.disabled=!!online;row.append(btn);
  });
  const now=el.querySelector('.now');
  if(now)el.scrollTop=now.offsetTop+now.offsetHeight-el.clientHeight*.75;else el.scrollTop=0;
}
function stop(){
  serial++;clearTimeout(timer);abort?.abort();abort=null;worker?.terminate();worker=null;
  busy='';hint=null;selected=-1;notice='';$('toast').hidden=true;
}
function pause(reason=''){
  if(moving()||over&&!review())return;
  stop();paused=true;notice=reason;draw();controls();
}
function position(n){
  b=start();s=1;cursor=n;
  for(const m of hist.slice(0,n)){play(b,m);s=-s;}
  legal=moves(b,s);
}
function go(n){
  if(online||moving()||n<0||n>hist.length)return;
  stop();position(n);paused=!over;draw();record();controls();
}
function begin(config,reset){
  stop();cfg=config;
  if(reset){hist=[];used=tokens=0;over=null;}
  position(hist.length);
  paused=false;
  scene.flip(online?online.side===-1:cfg[1].kind!=='human'&&cfg[-1].kind==='human');
  draw();record();controls();schedule();
}
function commit(m){
  stop();busy='moving';controls();
  const fromHere=online&&s===online.side,game=online;
  const text=notation(b,m),who=cfg[s].remote?'好友 · '+cfg[s].model:title(cfg[s]);
  scene.fly(m,()=>{
    if(game&&game!==online)return;
    play(b,m);s=-s;
    const check=checked(b,s);
    hist.push({...m,text,who,check,after:fen(b,s)});cursor++;
    busy='';legal=moves(b,s);over=outcome(b,s,hist,legal);
    sound(m.take?'take':'move');
    if(over||check){sound(over?'over':'check');toast(over?result():'将军',over?3600:1050);}
    if(fromHere)publish(cursor,iccs(m));
    if(online&&over)finished();
    draw();record();controls();schedule();
  });
}
function pick(i,from){
  if(!enabled()||!human())return;
  if(from>=0&&b[from]*s>0)selected=from;
  const move=legal.find(m=>m.from===selected&&m.to===i);
  if(move){commit(move);return;}
  hint=null;
  if(i>=0&&b[i]*s>0){
    selected=selected===i?-1:i;
    if(selected>=0){
      sound('select');
      if(!legal.some(m=>m.from===i))toast(checked(b,s)?'请先应将':'这枚棋子暂无可走的位置',1000);
    }
  }else if(i<0)selected=-1;
  else if(selected>=0)toast(checked(b,s)?'请先应将':'此处不能落子',800);
  draw();
}
function local(level){
  return new Promise((resolve,reject)=>{
    const w=worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
    w.onmessage=e=>{w.terminate();worker=null;resolve(e.data);};
    w.onerror=()=>{w.terminate();worker=null;reject(Error('本地棋手未能启动，请重新打开游戏。'));};
    w.postMessage({board:b,side:s,level,previous:hist.map(m=>m.after)});
  });
}
function schedule(){
  if(!enabled()||human()||waiting())return;
  if(document.hidden){pause('窗口已隐藏。回到棋盘后点继续。');return;}
  if(isCloud(cfg[s])&&used>=cfg.limit){pause(online?'本局请求达到上限。可在「好友」亲自接手。':'已达到本局 API 上限。点击棋手可调整上限或改用本地电脑。');return;}
  busy='ai';controls();
  const id=++serial,p=cfg[s],startTime=performance.now();
  timer=setTimeout(async()=>{
    try{
      let m;
      if(isCloud(p)){
        abort=new AbortController();used++;controls();
        const data=p.kind==='friend'?await friendMove(p.model,hist.map(iccs),abort.signal):await call('move',{provider:p.kind,model:p.model,revision:p.revision,fen:fen(b,s),side:s,legal:legal.map(iccs),recent:hist.slice(-12).map(iccs)},abort.signal);
        if(serial!==id)return;
        tokens+=data.tokens||0;m=legal.find(e=>iccs(e)===data.move);
      }else{
        const reply=await local(Number(p.model));if(serial!==id)return;
        m=legal.find(e=>e.from===reply?.from&&e.to===reply?.to);
      }
      if(!m)throw Error('未获得合法走法，请继续重试或点棋手切换。');
      timer=setTimeout(()=>{if(id===serial)commit(m);},Math.max(0,cfg.pace-(performance.now()-startTime)));
    }catch(e){if(id===serial)pause(names[p.kind]+' · '+e.message+(online?' 可点继续重试，或在「好友」亲自接手。':''));}
  },200);
}
$('hint').onclick=async()=>{
  if(!enabled()||!human())return;
  const id=++serial;busy='hint';selected=-1;hint=null;controls();draw();
  try{
    const m=await local(1);if(id!==serial)return;
    hint=m;busy='';draw();controls();toast('建议 · '+notation(b,m),1550);
  }catch(e){if(id===serial)pause(e.message);}
};
$('pause').onclick=()=>{
  if(review()){go(hist.length);return;}
  if(paused){paused=false;notice='';controls();schedule();}else pause();
};
$('undo').onclick=()=>{
  stop();
  const vsHuman=cfg[1].kind==='human'&&cfg[-1].kind==='human';
  do{hist.pop();}while(hist.length&&!automatic()&&!vsHuman&&cfg[hist.length%2?-1:1].kind!=='human');
  over=null;paused=automatic();position(hist.length);draw();record();controls();sound('select');
};
$('resign').onclick=()=>{
  const lose=human()?s:-s;
  pause();
  confirmAction(sideName(lose)+'认输？','本局将结束，棋谱仍可查看和导出。',()=>{
    stop();paused=false;over={win:-lose,why:'认输'};controls();sound('over');toast(result(),2600);
  });
};
$('save').onclick=()=>{
  const lines=['弈境 · 中国象棋',new Date().toLocaleString(),over?result():'未完局',''];
  hist.forEach((m,i)=>lines.push((Math.floor(i/2)+1)+' '+sideName(Math.sign(m.p))+'  '+m.text+(m.check?' 将军':'')+'  '+iccs(m)+'  '+m.who));
  lines.push('','FEN  '+hist.at(-1).after,'API 请求 '+used+' 次，已返回用量 '+tokens+' tokens');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/plain;charset=utf-8'}));
  a.download='弈境棋谱-'+Date.now()+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('home').onclick=()=>go(0);$('end').onclick=()=>go(hist.length);
$('next').onclick=()=>go(cursor+1);$('prev').onclick=()=>go(cursor-1);
$('flip').onclick=()=>scene.flip();
$('view').onclick=()=>{view=(view+1)%3;scene.cameraView([24,1,43][view]);toast(['经典视角','俯视视角','临桌视角'][view],780);};
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('可按 F11 切换全屏');}};
$('help').onclick=()=>$('guide').showModal();
for(const k of ['new','black','red','settings','help','friends'])$(k).addEventListener('click',()=>{if(busy&&!moving()&&!(online&&k==='friends'))pause();},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&busy==='ai')pause('窗口已隐藏，已暂停自动行棋。');});
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Escape'){selected=-1;hint=null;if(!moving())draw();return;}
  const k=({m:'sound',f:'flip',v:'view',' ':'pause',arrowleft:'prev',arrowright:'next'})[e.key.toLowerCase()];
  if(k){e.preventDefault();$(k).click();}
});
try{
  landscape($('land'));
  let drawTimer;
  addEventListener('resize',()=>{clearTimeout(drawTimer);drawTimer=setTimeout(()=>landscape($('land')),240);});
  scene=createScene($('board'),pick);
  initSettings({settings:()=>cfg.link?initial():cfg,begin,requiresReset:()=>!!hist.length||!!over,used:()=>used});
  function endOnline(reason){
    if(!online)return;
    online=null;stop();paused=false;
    if(reason){over={win:0,why:'联机结束',interrupted:true};notice=reason;}
    draw();record();controls();
  }
  initSharing({
    toast,
    begin(side,self,label,index,cap){
      online={side,index};
      begin({[side]:self,[-side]:{kind:'human',model:label,remote:true},link:true,
        limit:self.kind==='friend'?cap:60,pace:1400},true);
    },
    balance(left,cap){
      if(cfg[1].kind==='friend'||cfg[-1].kind==='friend')$('meter').textContent='共享余 '+left+' / '+cap;
    },
    take(localSeat){
      if(!online)return false;
      if(localSeat){
        if(moving())return false;
        if(!waiting()){stop();paused=false;}
        cfg[online.side]={kind:'human',model:''};
      }else{
        online.index=-1;cfg[-online.side].model='真人棋手';
        toast('好友已改为亲自下棋。');
      }
      if(!moving())draw();
      controls();return true;
    },
    canSponsor(history,index){
      return waiting()&&online.index===index&&!busy&&!over&&Array.isArray(history)&&
        history.length===hist.length&&history.every((c,i)=>c===iccs(hist[i]));
    },
    receive(ply,code){
      if(!waiting()||!enabled()||ply!==cursor+1)return false;
      const m=legal.find(move=>iccs(move)===code);
      if(!m)return false;
      commit(m);return true;
    },
    end:endOnline,
    onDisconnect(){
      if(online)endOnline('好友已断开，棋谱仍可导出。');
      else if(!over&&!review()&&[1,-1].some(n=>cfg[n].kind==='friend'))pause('好友代下连接已结束。可点击棋手改用本地电脑。');
    }
  });
  begin(cfg,true);
  $('loading').hidden=true;
}catch(e){
  $('loading').textContent='3D 棋盘启动失败，请用启用硬件加速的 Chrome 或 Edge 打开并刷新。';
  console.error(e);
}
