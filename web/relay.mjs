// Optional trusted WebSocket relay. Only in-memory reconnect tokens are used.
// The relay never receives a local service URL, game token, grant ticket or API key.
export function relayAddress(raw){
  let u;
  try{u=new URL(raw.trim());}catch{throw Error('请填写已部署的中继地址。');}
  if((u.protocol!=='wss:'&&!(u.protocol==='ws:'&&u.hostname==='127.0.0.1'))||
      u.username||u.password||u.search||u.hash||!['/','/xiangqi'].includes(u.pathname))
    throw Error('公网中继需用 wss://域名/xiangqi，不要在地址中放账号或密钥。');
  u.pathname='/xiangqi';return u.href;
}
export function connectRoom(url,room,events){
  let ws,closed=false,token='',linked=false,pin='',out=0,last=0,deadline,retry,first;
  const pending=new Map();
  function emit(obj){
    if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));
  }
  function fail(reason){
    if(!closed){channel.close();events.error(reason);}
  }
  function waiting(){
    linked=false;
    if(!deadline)deadline=setTimeout(()=>fail('中继重连超时，请重新创建房间。'),30000);
    events.network(false);
  }
  function receive(data){
    if(typeof data!=='string'||data.length>16384)throw Error();
    const m=JSON.parse(data);
    if(m.op==='end')return fail('房间已关闭或好友已退出。');
    if(m.op==='refused')return fail('房间不存在、已满或已过期，请检查号码。');
    if(m.op==='welcome'){
      if(!/^\d{6}$/.test(m.code)||typeof m.token!=='string'||m.token.length>100||
        (token&&(m.token!==token||m.code!==room)))throw Error();
      clearTimeout(first);token=m.token;room=m.code;
      if(!pin)events.room(room);
      return;
    }
    if(!token)throw Error();
    if(m.op==='wait'){waiting();return;}
    if(m.op==='linked'){
      if(!/^\d{6}$/.test(m.pin)||(pin&&pin!==m.pin))throw Error();
      clearTimeout(deadline);deadline=null;linked=true;
      if(!pin){pin=m.pin;events.linked(pin);}
      events.network(true);
      for(const obj of pending.values())emit(obj);
      return;
    }
    if(!Number.isSafeInteger(m.n)||m.n<1)throw Error();
    if(m.op==='ack'){pending.delete(m.n);return;}
    if(m.op!=='packet'||typeof m.body!=='string'||m.body.length>5500||m.n>last+1)throw Error();
    if(m.n===last+1){last=m.n;events.data(m.body);}
    emit({op:'ack',n:m.n});
  }
  function start(){
    if(closed)return;
    try{ws=new WebSocket(url);}catch{return fail('中继地址不可用。');}
    const current=ws;
    ws.onopen=()=>{
      if(current!==ws||closed)return;
      emit(token?{op:'resume',code:room,token}:room?{op:'join',code:room}:{op:'create'});
    };
    ws.onmessage=e=>{
      if(current!==ws||closed)return;
      try{receive(e.data);}catch{fail('房间消息异常，已断开。');}
    };
    ws.onclose=()=>{
      if(closed||current!==ws)return;
      if(!token)return fail('无法连接中继，请检查服务地址和网络。也可以使用直连模式。');
      waiting();retry=setTimeout(start,1200);
    };
  }
  const channel={
    get readyState(){return !closed&&pin?'open':'closed';},
    send(body){
      if(closed||!pin||pending.size>=32)throw Error('离线消息过多');
      const obj={op:'packet',n:++out,body};
      pending.set(out,obj);
      if(linked)emit(obj);
    },
    close(){
      if(closed)return;
      closed=true;
      clearTimeout(deadline);clearTimeout(retry);clearTimeout(first);
      emit({op:'leave'});ws?.close();pending.clear();token='';
    }
  };
  first=setTimeout(()=>fail('连接中继超时，请检查地址。'),13000);
  queueMicrotask(start);
  return channel;
}
