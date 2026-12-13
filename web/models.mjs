import {$} from './ui.mjs';
const initialView=new URLSearchParams(location.search);
const token=location.hash.slice(1)||sessionStorage.getItem('yijing.token')||'';
if(location.hash){
  sessionStorage.setItem('yijing.token',token);
  history.replaceState(null,'',location.pathname);
}
const providers={
  deepseek:['DeepSeek','deepseek-flash','deepseek-v4-pro'],
  kimi:['Kimi 国内','kimi-k3.1-pro','kimi-k3','kimi-k2.6'],
  'kimi-intl':['Kimi 国际','kimi-k3.1-pro','kimi-k3','kimi-k2.6'],
  openai:['OpenAI']
};
let friends=[];
let showFriendSetup;
export function setFriends(models){
  friends=models.slice();
  for(const s of [1,-1]){
    const kind=$('kind'+s);
    kind.querySelector('option[value="friend"]').disabled=!friends.length;
    if(kind.value==='friend')paintModels(s);
  }
}
export function friendSetup(duel){showFriendSetup(duel);}
export const names={human:'玩家',local:'本地电脑',friend:'好友代下',deepseek:'DeepSeek',kimi:'Kimi','kimi-intl':'Kimi 国际',openai:'OpenAI'};
export const levels=['入门','进阶','挑战'];
export const isCloud=p=>p.kind==='friend'||Object.hasOwn(providers,p.kind);
export const player=(kind,model)=>({kind,model:model??(kind==='local'?'1':kind==='friend'?friends[0]||'':providers[kind]?.[1]||'')});
export const title=p=>p.kind==='human'?'玩家':p.kind==='local'?'本地电脑 · '+levels[p.model]:p.model;
export const initial=()=>({1:player('human'),'-1':player('local'),limit:60,pace:1400});
const hosts={deepseek:'api.deepseek.com',kimi:'api.moonshot.cn','kimi-intl':'api.moonshot.ai',openai:'api.openai.com'};
const rows=new Map(),catalogs=new Map();
const sides=[1,-1];
const drafts=new Map();
let fetchingKeys=true;
let ready=[],connected=false,states={},canRemember=false,serial=0,legacy=false;
export async function call(path,data,signal){
  let resp;
  try{
    resp=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Game':token},body:JSON.stringify(data),signal});
  }catch{throw Error('本机服务未连接。请重新打开游戏。');}
  const result=await resp.json();
  if(!resp.ok)throw Error(result.error||'接口请求失败');
  return result;
}
function showKeys(){
  let busy=false;
  for(const [id,row] of rows){
    const {input,apply,test,clear,remember,status,detail}=row;
    const info=states[id]||{},has=ready.includes(id),draft=!!input.value.trim();
    const source=({memory:'本次已保存',saved:'已加密保存',env:'使用环境变量'})[info.source]||'已保存';
    const verified=({ok:'检测通过 · '+info.count+' 个模型',auth:'认证未通过 · 401',error:'检测失败'})[info.status]||'待检测';
    status.textContent=!connected?'服务未连接':legacy?'请启动新版':row.pending?row.pending:draft?'待应用':info.problem?'请检查密钥':has?source+' · '+verified:'未配置';
    status.dataset.tone=(!connected||legacy||(!draft&&info.problem))?'bad':draft||row.pending?'wait':info.status==='ok'?'ok':['auth','error'].includes(info.status)?'bad':'wait';
    input.placeholder=has?'••••••••  '+(info.length?'共 '+info.length+' 位':'已保存'):'粘贴完整 API Key';
    if(!draft&&!row.changed)remember.checked=info.source==='saved';
    remember.parentNode.hidden=!canRemember;
    remember.disabled=!!row.pending||(!draft&&info.source==='env');
    apply.disabled=!draft||!!row.pending||legacy;
    test.disabled=(!has&&!draft)||!!row.pending||legacy;
    clear.disabled=!!row.pending||legacy||(!draft&&!info.problem&&(!has||info.source==='env'));
    input.disabled=!!row.pending||legacy;
    detail.textContent=row.issue||(!draft&&info.problem)||'';
    detail.hidden=!detail.textContent;
    busy||=!!row.pending;
  }
  $('finishKeys').disabled=busy;
}
async function ping(){
  const n=++serial;
  try{
    const response=await call('ping',{});
    if(n!==serial)return;
    ready=response.ready;states=response.keys||{};legacy=!response.keys;
    canRemember=!!response.canRemember;connected=true;
  }catch{if(n===serial){connected=false;ready=[];}}
  if(n!==serial)return;
  fetchingKeys=false;
  for(const [id,entry] of catalogs){
    if(entry.revision!==states[id]?.revision){
      catalogs.delete(id);
      repaintProvider(id);
    }
  }
  showKeys();
  loadVisibleModels();
  if(legacy)$('keyStatus').textContent='这是旧版服务，请重新双击「启动弈境」打开 1.4.0 版。';
}
function keyMessage(text,error=false){
  $('keyStatus').textContent=text;$('keyStatus').classList.toggle('failed',error);
}
async function action(id,op){
  const row=rows.get(id);
  if(row.pending)return false;
  const name=providers[id][0];
  const raw=row.input.value,hasInput=!!raw.trim();
  row.issue='';row.pending=op==='test'?'检测中…':'保存中…';
  keyMessage('');showKeys();
  try{
    let revision=states[id]?.revision,cleaned=false;
    if(hasInput||op!=='test'){
      const data={provider:id,remember:row.remember.checked};
      if(op!=='remember')data.key=op==='clear'?'':raw;
      const saved=await call('key',data);
      revision=saved.state.revision;cleaned=saved.cleaned;
      row.input.value='';row.changed=false;
      const previous=catalogs.get(id);
      if(op==='remember'&&previous&&!previous.pending)previous.revision=revision;
      else catalogs.delete(id);
      states[id]=saved.state;ready=ready.filter(p=>p!==id);
      if(saved.ready)ready.push(id);
      repaintProvider(id);
      showKeys();
    }
    const note=cleaned?' 已移除复制时附带的格式。':'';
    if(op==='test'){
      const models=await fetchModels(id,revision);
      keyMessage(name+' 认证通过，读取到 '+models.length+' 个模型。'+note);
    }else if(op==='clear'){
      keyMessage(name+(ready.includes(id)?' 已清除手动密钥，当前使用环境变量。':' 已清除。'));
    }else{
      keyMessage(name+(states[id].source==='saved'?' 已用 Windows 加密保存。':' 已保存，仅本次有效。')+note);
    }
    return true;
  }catch(e){
    row.issue=e.message;
    if(op==='remember')row.changed=false;
    keyMessage(name+' · 请查看该平台下方的提示。',true);
    return false;
  }finally{
    await ping();row.pending='';showKeys();
  }
}
function keyRows(){
  for(const [id,[name]] of Object.entries(providers)){
    const line=document.createElement('section');
    line.innerHTML='<div class="keytitle"><b>'+name+'</b><small id="state-'+id+'" role="status"></small></div>'+
      '<div class="keyrow"><input type="password" autocomplete="off" spellcheck="false" aria-label="'+name+' 密钥" placeholder="粘贴完整 API Key"><button>应用</button><button>检测</button><button>清除</button></div>'+
      '<div class="keymeta"><span>'+hosts[id]+'</span><label><input type="checkbox" aria-label="本机记住 '+name+'">本机记住</label></div>'+
      '<p class="keyissue" role="alert" hidden></p>';
    const [input,remember]=line.querySelectorAll('input'),[apply,test,clear]=line.querySelectorAll('button');
    const row={input,remember,apply,test,clear,status:line.querySelector('small'),detail:line.querySelector('.keyissue')};
    rows.set(id,row);
    input.oninput=()=>{row.issue='';keyMessage('');showKeys();};
    input.onkeydown=e=>{if(e.key==='Enter'&&!test.disabled){e.preventDefault();test.click();}};
    remember.onchange=()=>{
      row.changed=true;
      if(ready.includes(id)&&!input.value.trim())action(id,'remember');
    };
    apply.onclick=()=>action(id,'apply');
    clear.onclick=()=>action(id,'clear');
    test.onclick=()=>action(id,'test');
    $('credentials').append(line);
  }
}
// Catalogs belong to a provider and key revision. Each seat keeps its own choice.
export async function availableForFriends(){
  await ping();
  if(!connected)throw Error('本机服务未连接。');
  const ids=['deepseek','kimi','kimi-intl'].filter(id=>ready.includes(id));
  if(!ids.length)throw Error('请先在「模型设置」配置 DeepSeek 或 Kimi。');
  const items=[],errors=[];
  await Promise.all(ids.map(async id=>{
    const revision=states[id].revision;
    try{
      const models=catalogs.get(id)?.models??await fetchModels(id,revision);
      for(const model of models)items.push({provider:id,model,revision,label:names[id]+' · '+model});
    }catch{errors.push(names[id]);}
  }));
  items.sort((a,b)=>ids.indexOf(a.provider)-ids.indexOf(b.provider)||a.model.localeCompare(b.model));
  if(!items.length)throw Error('无法读取可用型号，请在「模型设置」检测连接。');
  return {items,errors};
}
function repaintProvider(id){
  for(const s of sides)if($('kind'+s).value===id)paintModels(s);
}
async function fetchModels(id,revision){
  const old=catalogs.get(id);
  if(old?.pending&&old.revision===revision)return old.pending;
  const entry={revision,models:old?.revision===revision?old.models:null,error:''};
  catalogs.set(id,entry);
  entry.pending=call('models',{provider:id,revision}).then(({models})=>{
    if(catalogs.get(id)!==entry)throw Error('密钥已变更，请重新检测。');
    entry.models=[...new Set(models)];
    return entry.models;
  }).catch(e=>{
    entry.error=e.message;
    throw e;
  }).finally(()=>{
    entry.pending=null;
    if(catalogs.get(id)===entry)repaintProvider(id);
  });
  repaintProvider(id);
  return entry.pending;
}
function loadVisibleModels(force=false){
  if(!$('setup').open||$('keys').open||!connected||legacy)return;
  const active=new Set(sides.map(s=>$('kind'+s).value));
  for(const id of active){
    if(!ready.includes(id)||!Object.hasOwn(providers,id))continue;
    if(!force&&catalogs.has(id))continue;
    fetchModels(id,states[id].revision).catch(()=>{}); // Error shown next to the affected seat.
  }
}
function paintModels(s){
  const id=$('kind'+s).value;
  if(!isCloud({kind:id}))return;
  const shared=id==='friend';
  const entry=shared?{models:friends}:catalogs.get(id),select=$('model'+s),custom=$('custom'+s);
  $('toggle'+s).hidden=shared;
  if(shared)custom.hidden=true;
  const manual=!custom.hidden,info=$('info'+s),toggle=$('toggle'+s);
  const presets=shared?[]:providers[id].slice(1);
  const list=entry?.models??presets;
  const preferred=presets.find(m=>list.includes(m))||(id==='openai'&&list.find(m=>/^gpt-/.test(m)))||list[0];
  const wanted=select.dataset.wanted;
  select.replaceChildren(...list.map(m=>new Option(m,m)));
  if(list.length){
    select.value=list.includes(wanted)?wanted:preferred;
  }else select.add(new Option('未返回型号',''));
  select.hidden=manual;
  select.disabled=!!entry?.pending||!list.length;
  select.title=select.value;
  toggle.textContent=manual?'返回列表':'手动输入';
  const fallback=entry?.models?'上次列表':'预设型号';
  info.textContent=entry?.pending?'正在读取型号…':entry?.error?'读取失败 · '+fallback:
    entry?.models?'可选 '+list.length+' 个型号':'预设型号';
  info.classList.toggle('failed',!!entry?.error);
  info.title=entry?.error||'';
  $('refreshModels').disabled=sides.some(n=>catalogs.get($('kind'+n).value)?.pending);
}
function assign(s,p){
  const kind=$('kind'+s),level=$('level'+s),cloud=isCloud(p);
  kind.value=p.kind;level.hidden=p.kind!=='local';
  $('pick'+s).hidden=!cloud;$('details'+s).hidden=!cloud;
  if(cloud){
    $('model'+s).dataset.wanted=p.model;
    $('custom'+s).value=p.model;
    $('custom'+s).hidden=!p.manual;
    paintModels(s);
  }
  if(!level.hidden)level.value=p.model;
  refresh();
}
function get(s){
  const kind=$('kind'+s).value;
  if(kind==='local')return player(kind,$('level'+s).value);
  if(kind==='human')return player(kind);
  const manual=!$('custom'+s).hidden;
  return {kind,manual,model:manual?$('custom'+s).value.trim():$('model'+s).value};
}
function remember(s){
  const choice=get(s);
  drafts.set(s+'/'+choice.kind,choice);
}
function choose(s,kind){
  assign(s,drafts.get(s+'/'+kind)||player(kind));
  loadVisibleModels();
}
function preset(a,b){
  for(const s of sides)remember(s);
  assign(1,drafts.get('1/'+a)||player(a));
  assign(-1,drafts.get('-1/'+b)||player(b));
  loadVisibleModels();
}
function refresh(){
  const both=[1,-1].map(s=>$('kind'+s).value);
  const n=both.filter(p=>p==='human').length;
  $('cloud').hidden=!both.some(kind=>isCloud({kind}));
  const usesOwn=both.some(k=>Object.hasOwn(providers,k));
  $('refreshModels').hidden=!usesOwn;
  $('costNote').textContent=both.includes('friend')?
    '好友代下受对方的总次数和有效期限制，开新局不会重置。本人选择的其他云端棋手仍用自己的密钥。':
    '模型每次行棋可能产生费用，达到本局上限自动暂停。';
  ['duel','solo','two'].forEach((id,i)=>$(id).classList.toggle('active',i===n));
  $('pace').parentNode.hidden=n===2;
  $('setupError').textContent='';
}
export function initSettings({settings,begin,requiresReset,used}){
  for(const s of sides){
    const el=document.createElement('div'),color=s===1?'红方':'黑方';
    el.innerHTML='<label for="kind'+s+'">'+color+'</label><select id="kind'+s+'"></select>'+
      '<select aria-label="'+color+'难度" id="level'+s+'"></select>'+
      '<div id="pick'+s+'" class="modelPick" hidden><select id="model'+s+'" aria-label="'+color+'型号"></select>'+
      '<input id="custom'+s+'" spellcheck="false" autocomplete="off" aria-label="'+color+'手动型号" placeholder="输入模型 ID" hidden></div>'+
      '<div class="modelDetails" id="details'+s+'" hidden><small id="info'+s+'" role="status"></small>'+
      '<button id="toggle'+s+'" aria-label="'+color+'切换型号输入方式">手动输入</button></div>';
    $('fields').append(el);
    const kind=$('kind'+s);
    for(const [key,name] of Object.entries(names))kind.add(new Option(name,key));
    levels.forEach((t,i)=>$('level'+s).add(new Option(t,i)));
    const model=$('model'+s),custom=$('custom'+s);
    kind.onchange=()=>choose(s,kind.value);
    model.onchange=()=>{
      model.dataset.wanted=model.value;model.title=model.value;
      remember(s);$('setupError').textContent='';
    };
    custom.oninput=()=>{remember(s);$('setupError').textContent='';};
    $('level'+s).onchange=()=>remember(s);
    $('toggle'+s).onclick=()=>{
      if(custom.hidden){custom.value=model.value;custom.hidden=false;}
      else{model.dataset.wanted=custom.value.trim();custom.hidden=true;}
      paintModels(s);remember(s);
      if(custom.hidden)model.focus();else custom.select();
    };
  }
  setFriends([]);keyRows();ping();setInterval(ping,25000);
  function open(edit=false){
    const config=settings();drafts.clear();
    for(const s of sides){assign(s,config[s]);remember(s);}
    $('pace').value=config.pace;$('limit').value=config.limit;
    $('setup').querySelector('h2').textContent=edit?'更换棋手':'新对局';
    $('apply').hidden=!edit&&!requiresReset();
    $('setup').showModal();loadVisibleModels();
  }
  showFriendSetup=duel=>{
    if(!friends.length)return;
    open();assign(1,duel?player('friend'):player('human'));
    assign(-1,player('friend',friends[duel&&friends.length>1?1:0]));
  };
  $('new').onclick=()=>open();
  $('red').onclick=$('black').onclick=()=>open(true);
  $('solo').onclick=()=>preset('human','local');
  $('duel').onclick=()=>preset('deepseek','kimi');
  $('two').onclick=()=>preset('human','human');
  $('swap').onclick=()=>{
    const a=get(1),b=get(-1);assign(1,b);assign(-1,a);
    remember(1);remember(-1);
  };
  $('refreshModels').onclick=()=>{
    if(!sides.some(s=>ready.includes($('kind'+s).value))){
      $('setupError').textContent='请先设置所选平台的密钥。';return;
    }
    $('setupError').textContent='';loadVisibleModels(true);
  };
  $('settings').onclick=$('toKeys').onclick=()=>{
    keyMessage('');showKeys();ping();$('keys').showModal();
  };
  $('keys').onclose=()=>{for(const row of rows.values()){row.input.value='';row.changed=false;row.issue='';}loadVisibleModels();};
  $('finishKeys').onclick=async()=>{
    for(const [id,row] of rows){
      if(row.input.value.trim()&&!(await action(id,'apply')))return;
    }
    $('keys').close();
  };
  if(initialView.has('settings'))queueMicrotask(()=>$('settings').click());
  else if(initialView.has('duel'))queueMicrotask(()=>{open();$('duel').click();});
  async function save(reset){
    const fail=text=>$('setupError').textContent=text;
    if(fetchingKeys)return fail('正在读取密钥配置，请稍候。');
    if(sides.some(s=>catalogs.get($('kind'+s).value)?.pending&&$('custom'+s).hidden)){
      return fail('正在读取可选型号，请等列表更新后再开始。');
    }
    const config={1:get(1),'-1':get(-1),limit:Number($('limit').value),pace:Number($('pace').value)};
    const cloud=[config[1],config[-1]].filter(isCloud);
    if(cloud.length){
      await ping();
      if(!connected)return fail('本机服务不可用，请重新打开游戏。');
      for(const p of cloud){
        if(p.kind==='friend'){
          if(!friends.includes(p.model))return fail('请先通过「好友」连接提供额度的朋友。');
          continue;
        }
        if(!ready.includes(p.kind))return fail('请点「设置密钥」配置 '+providers[p.kind][0]+'。');
        if(!/^[\w][\w./:-]{0,159}$/.test(p.model))return fail('请检查模型 ID。');
      }
      if(!Number.isInteger(config.limit)||config.limit<1||config.limit>500)return fail('请求上限请填 1 到 500 之间的整数。');
      if(!reset&&used()>=config.limit)return fail('本局已请求 '+used()+' 次，请调高上限或开启新局。');
    }else config.limit=settings().limit;
    function proceed(){$('setup').close();begin(config,reset);}
    if(reset&&requiresReset())confirmAction('开始新局？','当前棋局和棋谱将被替换。',proceed);
    else proceed();
  }
  $('start').onclick=()=>save(true);$('apply').onclick=()=>save(false);
}
export function confirmAction(title,text,yes){
  $('question').textContent=title;$('details').textContent=text;
  $('yes').onclick=()=>{$('confirm').close();yes();};
  $('confirm').showModal();
}
