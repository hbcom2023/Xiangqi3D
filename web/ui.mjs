const paths={
 friends:'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v2',
 sound:'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',
 mute:'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6l-6 6',
 view:'M2 13l10-6 10 6-10 6z M2 17l10 6 10-6 M6 6l6-4 6 4',
 flip:'M2 9a10 10 0 0 1 17-4l2 3m0-5v5h-5 M22 15A10 10 0 0 1 5 19l-2-3m0 5v-5h5',
 full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2.25c-1.3.9-2 1.35-2 3M12 17v.3',
 settings:'M4 7h4m4 0h8M4 17h8m4 0h4M8 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0m4 10a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
 right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',home:'M17 5l-7 7 7 7M6 5v14',end:'M7 5l7 7-7 7M18 5v14',
 book:'M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2 M7 3v18m4-13h5m-5 4h5',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 undo:'M4 10h10a6 6 0 0 1 0 12h-3M10 4l-6 6 6 6',
 hint:'M9 17h6c0-4 4-4 4-9a7 7 0 0 0-14 0c0 5 4 5 4 9z M10 21h4',
 pause:'M7 5v14M17 5v14',play:'M6 4l13 8-13 8z',
 plus:'M4 12h16M12 4v16',flag:'M5 22V3m0 1c5-5 9 4 15 0v10c-6 4-10-5-15 0',
 close:'M5 5l14 14m0-14L5 19',
 empty:'M3 4h18v16H3z M9 4v16m6-16v16M3 9h18M3 15h18'
};
export const $=id=>document.getElementById(id);
export const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+paths[name]+'"/></svg>';
export function label(id,name,text){$(id).innerHTML=icon(name)+text;}
document.querySelectorAll('[data-i]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.i)));
document.querySelectorAll('[data-close]').forEach(el=>el.onclick=()=>el.closest('dialog').close());

let ctx,master,enabled=true;
try{enabled=localStorage.getItem('yijing.sound')!=='off';}catch{}
function setSound(){
  label('sound',enabled?'sound':'mute',enabled?'音效':'静音');
  $('sound').setAttribute('aria-pressed',enabled);
}
setSound();
function wake(){
  if(!enabled||!window.AudioContext)return;
  if(!ctx){
    ctx=new AudioContext();master=ctx.createGain();master.connect(ctx.destination);
  }
  if(ctx.state!=='running')ctx.resume().catch(()=>{});
}
document.addEventListener('pointerdown',wake);
document.addEventListener('keydown',wake);
$('sound').onclick=()=>{
  enabled=!enabled;setSound();
  try{localStorage.setItem('yijing.sound',enabled?'on':'off');}catch{}
  if(enabled){wake();if(master)master.gain.value=1;sound('select');}else if(master)master.gain.value=0;
};
export function sound(type){
  if(!enabled||!ctx)return;
  const now=ctx.currentTime;
  function tone(freq,delay,duration,amp,ratio=.91){
    const osc=ctx.createOscillator(),gain=ctx.createGain(),at=now+delay;
    osc.frequency.setValueAtTime(freq,at);osc.frequency.exponentialRampToValueAtTime(freq*ratio,at+duration);
    gain.gain.setValueAtTime(.0001,at);gain.gain.linearRampToValueAtTime(amp,at+.002);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    osc.connect(gain).connect(master);osc.start(at);osc.stop(at+duration);
  }
  function knock(at,pitch,vol){
    const data=ctx.createBuffer(1,Math.round(ctx.sampleRate*.036),ctx.sampleRate);
    const channel=data.getChannelData(0);
    for(let i=0;i<channel.length;i++)channel[i]=(2*Math.random()-1)*Math.exp(-i*7/channel.length)*vol*.29;
    const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value=3400*pitch;
    noise.buffer=data;noise.connect(filter).connect(master);noise.start(now+at);
    for(const [f,d,a] of [[328,.13,.26],[711,.095,.23],[1334,.075,.15],[2431,.054,.10]])tone(f*pitch,at,d,a*vol);
  }
  if(type==='select')knock(0,1.56,.48);
  else if(type==='take'){knock(0,1.19,.88);knock(.075,.82,1.08);}
  else if(type==='check'||type==='over'){
    (type==='check'?[523,784]:[392,523,587,784]).forEach((f,i)=>{tone(f,.125*i,.85,.14,1);tone(f*2.01,.125*i,.38,.046,1);});
  }else knock(0,.95+Math.random()*.09,.97);
}
