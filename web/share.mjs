import {$} from './ui.mjs';
import {connectRoom,relayAddress} from './relay.mjs';
import {start,moves,play,iccs,fen} from './rules.mjs';
import {call,setFriends,friendSetup,availableForFriends} from './models.mjs';

let session=null,role='host',available=[],hooks,loading=false;
const msg=text=>$('shareError').textContent=text||'';
const now=()=>performance.now();
const endsIn=minutes=>now()+minutes*60000;
const validId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const codePrefix=t=>t==='offer'?'YJ1-I.':'YJ1-R.';
const rnd=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');

async function transform(input,stream,limit){
  const reader=new Blob([input]).stream().pipeThrough(stream).getReader();
  const bytes=new Uint8Array(limit);
  let length=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)return bytes.subarray(0,length);
    if(length+value.length>limit){await reader.cancel();throw Error('连接码过长');}
    bytes.set(value,length);length+=value.length;
  }
}
// Exchange only a one-time nonce and a data-only WebRTC session description.
// The invitation never contains a portal credential, local URL or sponsorship ticket.
async function encode(s){
  const {type,sdp}=s.pc.localDescription;
  const bytes=await transform(new TextEncoder().encode(JSON.stringify([s.id,sdp])),
    new CompressionStream('deflate'),12000);
  return codePrefix(type)+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function decode(text,type){
  try{
    const code=text.replace(/\s/g,'');
    if(!code.startsWith(codePrefix(type))||code.length>18000)throw Error();
    const bytes=Uint8Array.from(atob(code.slice(6).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const decoded=await transform(bytes,new DecompressionStream('deflate'),24576);
    const [id,sdp]=JSON.parse(new TextDecoder().decode(decoded));
    if(!validId(id)||typeof sdp!=='string'||!sdp.startsWith('v=0')||
      (sdp.match(/^m=/gm)||[]).length!==1||!/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp)||
      !/^a=fingerprint:sha-256 /mi.test(sdp)||!/^a=candidate:/m.test(sdp))throw Error();
    return {id,description:{type,sdp}};
  }catch{throw Error(type==='offer'?'邀请码无效，请粘贴完整的 YJ1-I 连接码。':'回执码无效，请粘贴完整的 YJ1-R 连接码。');}
}
function send(s,content){
  if(s!==session||s.dc?.readyState!=='open')return false;
  try{s.dc.send(JSON.stringify(content));return true;}catch{return false;}
}
function dispose(reason=''){
  const s=session;
  if(!s)return;
  send(s,{t:'bye'});
  session=null;
  clearTimeout(s.timer);clearInterval(s.clock);
  s.dc?.close();s.pc?.close();
  if(s.ticket)call('revoke',{ticket:s.ticket}).catch(()=>{});
  s.pending?.finish(Error('好友连接已断开。'));
  if(s.live){
    if(s.role==='guest')setFriends([]);
    unlockPanel();hooks.onDisconnect();
  }
  $('pairing').hidden=$('liveShare').hidden=$('disconnect').hidden=true;
  $('shareIntro').hidden=false;
  $('roomPanel').hidden=true;
  $('netStatus').textContent=$('pairPin').textContent=$('roomNumber').textContent=$('roomCode').value='';
  $('acceptRoom').disabled=false;
  $('outgoing').value=$('replyText').value=$('incoming').value='';
  $('friends').classList.remove('live');
  $('lending').checked=false;$('lendForm').hidden=true;
  $('seat').value='human';
  $('friends').title='好友联机';
  $('makeCode').disabled=false;
  $('acceptReply').disabled=false;
  msg(reason);
  if(reason&&!$('sharing').open)hooks.toast(reason,2600);
}
function deadline(s,ms,reason){
  clearTimeout(s.timer);
  s.timer=setTimeout(()=>{if(s===session)dispose(reason);},ms);
}
function paint(s){
  if(s!==session||!s.live)return;
  const sec=Math.max(0,Math.ceil((s.until-now())/1000));
  if(!s.cap)return;
  if(!sec){s.left=0;if(s.ticket){call('revoke',{ticket:s.ticket}).catch(()=>{});s.ticket=null;}}
  $('shareClock').textContent=!sec?'共享已到期':'剩余 '+Math.floor(sec/60)+' 分 '+String(sec%60).padStart(2,'0')+' 秒';
  $('shareCount').textContent='剩余 '+s.left+' / '+s.cap+' 次';
  $('shareProgress').value=s.left;
  hooks.balance(s.left,s.cap);
  $('friends').title='好友代下 · 还剩 '+s.left+' 次';
  $('shareState').textContent=s.working?'正在请求模型走法…':!s.left?'共享已结束。仍可亲自下棋，或选本地电脑。':
    s.role==='host'?'请保持游戏窗口和网络连接。关闭此面板仍可代下，断开后停止接受请求。':
    '选择玩法后确认开局。好友承担代下费用。';
  for(const id of ['watchFriends','vsFriend'])$(id).disabled=!s.left;
}
function live(s){
  s.live=true;
  clearTimeout(s.timer);
  $('pairing').hidden=true;$('liveShare').hidden=false;
  $('friends').classList.add('live');
  $('disconnect').textContent='断开连接';
  $('sharedChoices').textContent=s.models.join('\n');
  $('shareProgress').max=s.cap||1;
  $('pool').hidden=$('shareClock').hidden=!s.cap;
  $('shareRole').textContent=s.role==='host'?'好友已连接 · 我执红':'好友已连接 · 我执黑';
  s.own=[];seats(s);room(s);
  if(s.role==='guest')setFriends(s.models);
  $('outgoing').value=$('replyText').value=$('incoming').value='';
  msg('');paint(s);s.clock=setInterval(()=>paint(s),1000);
  if(!$('sharing').open)hooks.toast('好友已连接，点击「好友」查看。',2500);
}

// Guests only supply move coordinates. Never forward guest-provided prompts,
// board text, model IDs, provider names, response bodies or network addresses.
export function reconstruct(history){
  if(!Array.isArray(history)||history.length>600)throw Error('棋谱超长');
  const board=start();let side=1;
  for(const code of history){
    if(typeof code!=='string'||!/^[a-i]\d[a-i]\d$/.test(code))throw Error('棋谱格式有误');
    const pick=moves(board,side).find(m=>iccs(m)===code);
    if(!pick)throw Error('非法走法');
    play(board,pick);side=-side;
  }
  const legal=moves(board,side).map(iccs);
  if(!legal.length)throw Error('终局');
  return {fen:fen(board,side),side,legal,recent:history.slice(-12)};
}
async function serve(s,request){
  const {n,index,history}=request;
  if(!Number.isSafeInteger(n)||n<=s.last||!Number.isInteger(index)||index<0||index>=s.models.length)
    return dispose('对方请求不符合棋局约定，已断开。');
  s.last=n;
  const reject=error=>send(s,{t:'result',n,error,left:s.left});
  if(now()>=s.until||!s.left)return reject('好友授权已到期或次数用完。');
  if(s.working)return reject('上一着尚未返回，请稍后再试。');
  let turn;
  try{turn=reconstruct(history);}catch{return dispose('收到不合法的棋谱，已断开。');}
  s.working=true;paint(s);
  try{
    const reply=await call('sponsored',{ticket:s.ticket,index,...turn});
    if(session!==s)return;
    s.left=reply.left;
    if(reply.error){
      msg(reply.error);
      reject('好友的模型未返回可用走法，请联系好友查看提示。');
    }else{
      msg('');send(s,{t:'result',n,left:s.left,move:reply.move});
    }
  }catch(e){
    if(session===s){msg(e.message);reject('提供额度的电脑暂时无法代下，请联系好友。');}
  }finally{s.working=false;paint(s);}
}
function receive(s,data){
  if(s!==session)return;
  try{
    if(typeof data!=='string'||data.length>5500)throw Error();
    const m=JSON.parse(data);
    if(m.t==='bye'){dispose('好友已断开连接。');return;}
    if(s.live&&matchMessage(s,m))return;
    if(s.role==='host'&&s.live&&m.t==='turn'){
      if(s.game&&!hooks.canSponsor(m.history,m.index))throw Error();
      serve(s,m).catch(()=>{if(s===session)dispose('处理棋局失败，已断开。');});return;
    }
    if(s.role!=='guest')throw Error();
    if(m.t==='ready'&&!s.live){
      if(!Array.isArray(m.models)||m.models.length>2||
        !m.models.every(x=>typeof x==='string'&&/^(?:DeepSeek|Kimi|Kimi 国际) · [\w.\/:-]{1,160}$/.test(x))||
        !Number.isInteger(m.cap)||m.cap<0||m.cap>500||!!m.cap!==!!m.models.length||![10,30,60,120].includes(m.minutes))throw Error();
      s.models=m.models;s.cap=s.left=m.cap;s.until=endsIn(m.minutes);live(s);return;
    }
    if(m.t==='balance'&&s.live&&Number.isInteger(m.left)&&m.left>=0&&m.left<=s.left){
      s.left=m.left;paint(s);return;
    }
    if(m.t==='result'&&s.live&&Number.isInteger(m.left)&&m.left>=0&&m.left<=s.left){
      s.left=m.left;paint(s);
      if(!s.pending||m.n!==s.pending.n)return;
      if(typeof m.error==='string')s.pending.finish(Error(m.error.slice(0,110)));
      else if(typeof m.move==='string'&&/^[a-i]\d[a-i]\d$/.test(m.move))s.pending.finish(null,{move:m.move});
      else throw Error();
      return;
    }
    throw Error();
  }catch{dispose('收到无效的联机数据，已断开。');}
}
async function hostMove(s,model,history){
  const index=s.models.indexOf(model);
  if(!s.ticket||!s.left||s.until<=now()||index<0)throw Error('共享次数用完或已到期。');
  if(s.working)throw Error('正在代下，请稍后再试。');
  s.working=true;paint(s);
  try{
    const data=await call('sponsored',{ticket:s.ticket,index,...reconstruct(history)});
    if(s!==session)throw Error('连接已断开。');
    s.left=data.left;
    send(s,{t:'balance',left:data.left});
    if(data.error)throw Error(data.error);
    return {move:data.move};
  }finally{s.working=false;paint(s);}
}
export function friendMove(model,history,signal){
  if(session?.game&&session.role==='host')return hostMove(session,model,history);
  return new Promise((resolve,reject)=>{
    const s=session;
    if(!s?.live||s.role!=='guest'||s.models.indexOf(model)<0)return reject(Error('请先通过「好友」连接提供额度的朋友。'));
    if(!s.left||s.until<=now())return reject(Error('好友额度已用完或已到期。'));
    if(s.pending)return reject(Error('上一着尚未完成。'));
    const n=++s.last;
    const timeout=setTimeout(()=>finish(Error('好友响应超时，请检查网络。')),100000);
    const cancel=()=>finish(Error('本次已暂停。'));
    function finish(error,value){
      if(s.pending?.n!==n)return;
      clearTimeout(timeout);signal.removeEventListener('abort',cancel);s.pending=null;
      if(error)reject(error);else resolve(value);
    }
    s.pending={n,finish};
    signal.addEventListener('abort',cancel,{once:true});
    if(!send(s,{t:'turn',n,index:s.models.indexOf(model),history}))finish(Error('好友连接已断开。'));
  });
}

// A game starts only after each player has chosen their own seat on this device.
// A peer may announce its seat for display, never assign the local model or colour.
function seats(s){
  const select=$('seat'),prev=select.value;
  select.replaceChildren(new Option('我亲自下','human'));
  for(const [i,name] of ['入门','进阶','挑战'].entries())select.add(new Option('本地电脑 · '+name,'local-'+i));
  s.models.forEach((label,i)=>select.add(new Option('共享 · '+label,'shared-'+i)));
  s.own.forEach(({label},i)=>select.add(new Option('自用 · '+label,'own-'+i)));
  if([...select.options].some(o=>o.value===prev))select.value=prev;
  cost(s);
}
function cost(s){
  const v=$('seat').value;
  $('seatCost').textContent=v.startsWith('own-')?'由你自己的账户付费，本局最多请求 60 次。':
    v.startsWith('shared-')?'使用邀请方的共享额度，双方共用剩余次数。':'该棋手不使用 API。';
}
function unlockPanel(){
  $('sharing').querySelector('[data-close]').disabled=false;
}
function room(s){
  if(session!==s)return;
  const game=!!s.game,blocked=game||!!s.mine;
  $('seatTitle').textContent=game?'同盘对弈中':'和好友同盘对弈';
  $('seat').parentElement.hidden=$('seatCost').hidden=game;
  $('seat').disabled=blocked;
  $('ownModels').hidden=blocked||!!s.own.length||s.role==='host'&&!!s.cap;
  $('joinActions').hidden=$('soloTitle').hidden=blocked||s.role==='host'||!s.cap;
  $('takeSeat').hidden=!game||s.mine.player.kind==='human';
  $('leaveMatch').hidden=!game;
  $('gameReady').disabled=!!s.mine&&!game;
  $('gameReady').textContent=game?'回到棋盘':s.mine?'等待好友准备…':'准备对弈 · 开始新局';
  $('seatState').textContent=game?'关闭面板可继续对局。双方都能结束本局，连接和剩余额度保留。':
    (s.theirs?'好友已准备 · '+s.theirs.label:'等待好友选择棋手')+'。双方准备后将替换当前棋局。';
  $('sharing').querySelector('[data-close]').disabled=!!s.mine&&!game;
}
function ready(s){
  if(s.game){$('sharing').close();return;}
  if(s.mine)return;
  const [kind,n]=$('seat').value.split('-');
  const player=kind==='own'?{kind:s.own[n].provider,model:s.own[n].model,revision:s.own[n].revision}:
    kind==='shared'?{kind:'friend',model:s.models[n]}:{kind,model:n||''};
  if(kind==='shared'&&!s.left)return msg('共享已到期或次数用完，可选亲自下或本地电脑。');
  const label=kind==='human'?'真人棋手':$('seat').selectedOptions[0].textContent;
  s.mine={id:rnd(),player,label};
  if(!send(s,{t:'seat',id:s.mine.id,label,index:kind==='shared'?Number(n):-1}))return dispose('未能发送准备状态。');
  msg('');tryStart(s);
}
function tryStart(s){
  if(!s.mine||!s.theirs){room(s);return;}
  const red=s.role==='host';
  s.game=red?s.mine.id+s.theirs.id:s.theirs.id+s.mine.id;
  room(s);unlockPanel();$('sharing').close();
  hooks.begin(red?1:-1,s.mine.player,s.theirs.label,s.theirs.index,s.cap);
}
function finishGame(s,reason){
  s.game=s.mine=s.theirs=null;
  room(s);hooks.end(reason);
}
function matchMessage(s,m){
  if(m.t==='seat'){
    if(s.game||s.theirs||!validId(m.id)||!Number.isInteger(m.index)||m.index< -1||m.index>=s.models.length||
      typeof m.label!=='string'||m.label.length>210||!/^[\u4e00-\u9fa5\w .\/:·-]+$/.test(m.label))throw Error();
    s.theirs={id:m.id,label:m.label,index:m.index};
    tryStart(s);return true;
  }
  if(m.t==='move'||m.t==='end'||m.t==='human'){
    if(!s.game||s.game!==m.id){
      if(s.previous===m.id)return true;
      throw Error();
    }
    if(m.t==='human'){
      s.theirs.label='真人棋手';s.theirs.index=-1;hooks.take(false);
    }else if(m.t==='move'){
      if(!hooks.receive(m.ply,m.code))throw Error();
    }else{
      s.previous=s.game;finishGame(s,'好友结束了本局。');
    }
    return true;
  }
  return false;
}
export function publish(ply,code){
  const s=session;
  if(!s?.game||!send(s,{t:'move',id:s.game,ply,code}))dispose('联机对局中断。');
}
export function balance(){
  const s=session;
  return s?.live&&s.cap?'共享余 '+s.left+' / '+s.cap:'';
}
export function finished(){
  const s=session;
  if(s?.game){s.previous=s.game;finishGame(s,'');}
}
function selectRole(next){
  if(session)return;
  role=next;msg('');
  const host=role==='host';
  $('asGuest').classList.toggle('active',!host);
  $('asHost').classList.toggle('active',host);
  $('hostForm').hidden=!host;
  const relay=$('netMode').value==='room';
  $('guestForm').hidden=host||relay;
  $('joinCode').hidden=host;
  $('serverForm').hidden=!relay;$('directNote').hidden=relay;
  $('makeCode').textContent=relay?(host?'创建六位房间':'加入房间'):host?'生成邀请码':'生成回执码';
}
async function refresh(){
  if(loading)return;
  loading=true;available=[];
  $('readLending').disabled=true;$('makeCode').disabled=true;
  $('lendA').replaceChildren();$('lendB').replaceChildren(new Option('不开放第二个',''));
  msg('正在读取你的可用型号…');
  try{
    const {items,errors}=await availableForFriends();
    available=items;
    items.forEach(({label},i)=>{
      $('lendA').add(new Option(label,i));
      $('lendB').add(new Option(label,i));
    });
    const index=items.findIndex(item=>item.provider==='deepseek'&&item.model.includes('flash'));
    if(index>=0)$('lendA').value=index;
    msg(errors.length?'部分平台未能读取，请检查 '+errors.join('、')+'。':'');
  }catch(e){msg(e.message);}
  finally{loading=false;$('readLending').disabled=false;$('makeCode').disabled=false;}
}
const retry='未能直连。请双方重新生成连接码，或改用同一局域网。部分网络会阻止直连。';
function attach(s){
  const pc=s.pc=new RTCPeerConnection({iceServers:$('lanOnly').checked?[]:
    [{urls:['stun:stun.cloudflare.com:3478']}]});
  const dc=s.dc=pc.createDataChannel('yijing',{negotiated:true,id:0,ordered:true});
  const failed=()=>{if(s===session)dispose(s.live?'好友已离线，连接已断开。':retry);};
  pc.onconnectionstatechange=()=>{
    if(['failed','closed'].includes(pc.connectionState))failed();
    if(pc.connectionState==='disconnected'&&s.live)deadline(s,12000,'网络中断，已停止好友联机。');
    if(pc.connectionState==='connected'&&s.live)clearTimeout(s.timer);
  };
  dc.onerror=dc.onclose=failed;
  dc.onmessage=e=>receive(s,e.data);
  dc.onopen=()=>{
    if(s!==session||s.role!=='host')return;
    if(!s.accepted)return failed();
    live(s);
    if(!send(s,{t:'ready',models:s.models,cap:s.cap,minutes:s.minutes}))failed();
  };
}
async function collect(pc){
  if(pc.iceGatheringState==='complete')return;
  await new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();};
    const check=()=>{if(pc.iceGatheringState==='complete')done();};
    const timer=setTimeout(done,6500);
    pc.addEventListener('icegatheringstatechange',check);check();
  });
}
function startRoom(s){
  const host=s.role==='host',code=host?'':$('roomCode').value.trim();
  const url=relayAddress($('relayURL').value);
  if(!host&&!/^\d{6}$/.test(code))throw Error('请输入六位房间号。');
  $('shareIntro').hidden=true;$('pairing').hidden=$('disconnect').hidden=false;
  $('disconnect').textContent='取消配对';
  $('outBlock').hidden=$('replyBlock').hidden=$('acceptRoom').hidden=$('pinLine').hidden=true;
  $('pairTitle').textContent=host?'创建中继房间':'加入中继房间';
  $('pairMessage').textContent='正在连接中继…';
  $('roomPanel').hidden=true;
  deadline(s,600000,'配对超时，请重新创建房间。');
  s.dc=connectRoom(url,code,{
    room(n){
      if(s!==session)return;
      $('roomNumber').textContent=n;$('roomPanel').hidden=false;
      $('pairMessage').textContent=host?'请把房间号私发给朋友，等待对方加入。':'请等待邀请人上线。';
    },
    linked(pin){
      if(s!==session)return;
      s.pin=pin;$('pairPin').textContent=pin;$('pinLine').hidden=false;
      $('pairMessage').textContent='请和朋友私下核对两端显示的核对码。不一致请立即断开。'+(host?'':'请等待邀请人确认。');
      $('acceptRoom').hidden=!host;
      $('acceptRoom').textContent=s.cap?'核对一致，允许共享 '+s.cap+' 次 · '+s.minutes+' 分钟':'核对一致，确认连接';
    },
    network(connected){
      if(s!==session)return;
      const tip=connected?'':'连接中断，等待重连…';
      $('netStatus').textContent=tip;
      $('acceptRoom').disabled=!connected||!!s.accepted;
      if(!connected&&!$('sharing').open)hooks.toast(tip,4500);
    },
    data(body){receive(s,body);},
    error(reason){if(s===session)dispose(reason);}
  });
}
async function pair(){
  if(session||loading)return;
  const host=role==='host',lend=host&&$('lending').checked;
  const choices=lend?[...new Set([$('lendA').value,$('lendB').value].filter(Boolean))].map(i=>available[i]):[];
  const cap=lend?Number($('shareCap').value):0,minutes=Number($('minutes').value);
  if(lend&&(!choices.length||!choices.every(Boolean)))return msg('请选择共享的型号。可在「模型设置」中添加密钥后重试。');
  if(lend&&(!Number.isInteger(cap)||cap<1||cap>500))return msg('总次数请填 1 到 500 之间的整数。');
  const relay=$('netMode').value==='room';
  if(!relay&&(!window.RTCPeerConnection||!window.CompressionStream))return msg('请升级 Chrome 或 Edge 后重试。');
  const s=session={role,relay,id:rnd(),choices,models:choices.map(x=>x.label),cap,left:cap,minutes,last:0,live:false};
  $('makeCode').disabled=true;msg('');
  try{
    if(relay)return startRoom(s);
    $('roomPanel').hidden=true;
    const offer=host?null:await decode($('incoming').value,'offer');
    if(session!==s)return;
    if(offer)s.id=offer.id;
    $('shareIntro').hidden=true;$('pairing').hidden=$('disconnect').hidden=false;
    $('disconnect').textContent='取消配对';
    $('outBlock').hidden=$('replyBlock').hidden=true;
    $('pairTitle').textContent=host?'邀请好友':'加入好友';
    $('pairMessage').textContent='正在准备直连地址，请稍候…';
    attach(s);
    if(offer)await s.pc.setRemoteDescription(offer.description);
    await s.pc.setLocalDescription(host?await s.pc.createOffer():await s.pc.createAnswer());
    await collect(s.pc);
    if(session!==s||s.live)return;
    if(!/^a=candidate:/m.test(s.pc.localDescription.sdp))throw Error(retry);
    const code=await encode(s);
    if(session!==s||s.live)return;
    $('outgoing').value=code;$('outBlock').hidden=false;$('replyBlock').hidden=!host;
    $('pairMessage').textContent=host?'把邀请码私发给好友。请在 10 分钟内粘贴好友的回执码，再确认连接。':
      '把下面的回执码私发给邀请人。请保持窗口打开，等待对方确认。';
    if(!$('lanOnly').checked){
      const mapped=/^a=candidate:.* typ srflx(?:\s|$)/m.test(s.pc.localDescription.sdp);
      $('pairMessage').textContent+=mapped?' 已获取公网映射，能否直连还需双方确认。':
        ' 未获取公网映射，异地直连可能失败。可换网络或使用已部署的中继房间。';
    }
    $('acceptReply').textContent=lend?'确认连接并共享 '+s.cap+' 次 · '+s.minutes+' 分钟':'确认连接 · 不共享额度';
    deadline(s,600000,'配对已超时，请重新邀请。');
  }catch(e){
    if(session===s){const code=$('incoming').value;dispose(e.name==='Error'?e.message:retry);$('incoming').value=code;}
  }
}
async function accept(){
  const s=session;
  if(!s||s.role!=='host'||s.accepted)return;
  if(s.relay&&!s.pin)return;
  $('acceptRoom').disabled=$('acceptReply').disabled=true;msg('');
  try{
    const answer=s.relay?null:await decode($('replyText').value,'answer');
    if(s!==session)return;
    if(answer&&s.id!==answer.id)throw Error('回执码与本次邀请不匹配。');
    if(s.cap){
      const {ticket}=await call('grant',{choices:s.choices,cap:s.cap,minutes:s.minutes});
      if(s!==session){call('revoke',{ticket}).catch(()=>{});return;}
      s.ticket=ticket;
    }
    s.accepted=true;s.until=endsIn(s.minutes);
    if(s.relay){
      live(s);
      if(!send(s,{t:'ready',models:s.models,cap:s.cap,minutes:s.minutes}))dispose('中继连接已关闭。');
      return;
    }
    $('pairMessage').textContent='正在与好友建立连接…';$('replyBlock').hidden=$('outBlock').hidden=true;
    deadline(s,36000,retry);
    await s.pc.setRemoteDescription(answer.description);
  }catch(e){
    if(s!==session)return;
    if(s.accepted)return dispose(retry);
    msg(e.message);$('acceptRoom').disabled=$('acceptReply').disabled=false;
  }
}
export function initSharing(callbacks){
  hooks=callbacks;
  selectRole('host');
  $('friends').onclick=()=>$('sharing').showModal();
  $('sharing').oncancel=e=>{if(session?.mine&&!session.game)e.preventDefault();};
  $('asHost').onclick=()=>selectRole('host');
  $('asGuest').onclick=()=>selectRole('guest');
  $('lending').onchange=()=>{
    $('lendForm').hidden=!$('lending').checked;
    if($('lending').checked)refresh();else msg('');
  };
  $('readLending').onclick=refresh;
  $('netMode').onchange=()=>selectRole(role);
  $('acceptRoom').onclick=accept;
  $('copyRoom').onclick=async()=>{
    try{await navigator.clipboard.writeText($('roomNumber').textContent);msg('房间号已复制，请只发给你的朋友。');}
    catch{msg('请手动复制六位房间号。');}
  };
  $('makeCode').onclick=pair;
  $('acceptReply').onclick=accept;
  $('copyLink').onclick=async()=>{
    try{await navigator.clipboard.writeText($('outgoing').value);msg('已复制，请私发给好友。');}
    catch{$('outgoing').select();msg('请按 Ctrl+C 复制选中的连接码。');}
  };
  $('seat').onchange=()=>cost(session);
  $('ownModels').onclick=async()=>{
    const s=session;
    $('ownModels').disabled=true;msg('正在读取本机模型…');
    try{
      const {items}=await availableForFriends();
      if(s===session&&!s.mine){s.own=items;seats(s);room(s);msg('');}
    }catch(e){if(session===s)msg(e.message);}
    finally{$('ownModels').disabled=false;}
  };
  $('gameReady').onclick=()=>ready(session);
  $('takeSeat').onclick=()=>{
    const s=session;
    if(!s?.game||!hooks.take(true))return msg('正在落子，请稍后再试。');
    if(!send(s,{t:'human',id:s.game}))return dispose('好友已断开。');
    s.mine.player={kind:'human',model:''};s.mine.label='真人棋手';
    room(s);$('sharing').close();
  };
  $('leaveMatch').onclick=()=>{
    const s=session;if(!s?.game)return;
    send(s,{t:'end',id:s.game});s.previous=s.game;finishGame(s,'本局已结束。');
  };
  $('disconnect').onclick=()=>dispose('已断开，已提交的模型请求仍可能计费。');
  for(const k of ['vsFriend','watchFriends'])$(k).onclick=()=>{
    if(!session?.left||session.mine)return;
    $('sharing').close();friendSetup(k==='watchFriends');
  };
  addEventListener('pagehide',()=>dispose());
}
