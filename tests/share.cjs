const test=require('./screen.cjs'),assert=require('node:assert/strict');
const see=(p,id,txt)=>p.locator('#'+id).filter({hasText:txt}).waitFor({timeout:18000});
const click=(p,id)=>p.locator('#'+id).click();
const bothPacked=!!process.env.YIJING_EXE&&process.argv.includes('--both-packed');
const relay=process.env.YIJING_TEST_RELAY;
if(relay&&!/^ws:\/\/127\.0\.0\.1:\d+\/xiangqi$/.test(relay))throw Error('Only a local test relay is allowed.');
const open=async p=>{if(!await p.locator('#sharing').isVisible())await click(p,'friends');};
const waitCode=(p,prefix)=>p.waitForFunction(pre=>document.getElementById('outgoing').value.startsWith(pre),prefix);
async function pair(h,g,cap=0){
  for(const p of [h,g]){await open(p);await p.check('#lanOnly');}
  await click(h,'asHost');await click(g,'asGuest');
  if(relay)await g.selectOption('#netMode','direct');
  await g.fill('#incoming','this code must not work');
  await click(g,'makeCode');await see(g,'shareError','无效');
  if(cap){
    await h.check('#lending');
    await h.waitForFunction(()=>document.querySelector('#lendA').options.length===8);
    await h.selectOption('#lendA','0');await h.selectOption('#lendB','2');
    await h.fill('#shareCap',String(cap));
  }
  if(relay){
    for(const p of [h,g]){
      await p.selectOption('#netMode','room');await p.fill('#relayURL',relay);
      await p.evaluate(()=>{
        if(window.testSockets)return;
        window.testSockets=[];
        const Base=WebSocket;
        window.WebSocket=class extends Base{
          constructor(...args){super(...args);window.testSockets.push(this);}
        };
      });
    }
    await click(h,'makeCode');await h.locator('#roomNumber').waitFor();
    const code=await h.innerText('#roomNumber');
    assert.match(code,/^\d{6}$/);
    await g.fill('#roomCode',code);await click(g,'makeCode');
    await h.locator('#acceptRoom').waitFor();await g.locator('#pairPin').waitFor();
    assert.equal(await h.innerText('#pairPin'),await g.innerText('#pairPin'));
    assert.equal(await g.locator('#liveShare').isVisible(),false);
    await click(h,'acceptRoom');
    for(const p of [h,g])await p.locator('#liveShare').waitFor();
    console.log('Relay room joined, code verified. Shared cap',cap);
    return;
  }
  await click(h,'makeCode');await waitCode(h,'YJ1-I.');
  const offer=await h.inputValue('#outgoing');
  await g.fill('#incoming',offer);await click(g,'makeCode');await waitCode(g,'YJ1-R.');
  const answer=await g.inputValue('#outgoing');
  await h.fill('#replyText',offer);await click(h,'acceptReply');await see(h,'shareError','无效');
  await h.fill('#replyText',answer);await click(h,'acceptReply');
  await Promise.all([h,g].map(p=>p.locator('#liveShare').waitFor({timeout:20000})));
  console.log('Paired two independent browsers, LAN candidates only. Quota',cap);
}
async function play(h,g,a,b){
  await h.selectOption('#seat',a);await g.selectOption('#seat',b);
  await click(h,'gameReady');await see(g,'seatState','好友已准备');
  await click(g,'gameReady');for(const p of [h,g])await see(p,'mode','好友联机');
}
test(async(h,hostShot)=>{
  const hosts=['deepseek','kimi'],sent=[],onGuest=[];
  h.on('request',r=>{if(r.url().endsWith('/api/sponsored'))sent.push(r.postDataJSON().index);});
  if(!bothPacked){
  await h.locator('#keys').waitFor();
  for(let i=0;i<2;i++){
    const row=h.locator('.keyrow').nth(i);
    await row.locator('input').fill(['sk-test-deepseek-11111','sk-test-kimi-22222'][i]);
    await row.getByRole('button',{name:'检测'}).click();await see(h,'state-'+hosts[i],'检测通过');
  }
  await click(h,'finishKeys');
  }
  await test(async(g,guestShot)=>{
    g.on('request',r=>{if(/\/api\/(grant|sponsored|move|models|key)$/.test(r.url()))onGuest.push('unexpected');});
    try{
      await pair(h,g);
      assert.equal(await g.locator('#pool').isVisible(),false);
      await play(h,g,'human','human');
      await see(g,'status','等待好友');
      if(relay){
        await g.evaluate(()=>window.testSockets.at(-1).close());
        await g.waitForFunction(()=>document.getElementById('netStatus').textContent.includes('等待'));
      }
      for(const [i,p] of [h,g].entries()){
        await p.mouse.click(389,584);await p.mouse.click(616,586);
        for(const o of [h,g])await see(o,'step',(i+1)+' / '+(i+1));
        assert.equal(await h.innerText('#history'),await g.innerText('#history'));
      }
      if(relay){
        assert.equal(await g.evaluate(()=>window.testSockets.length),2);
        console.log('Recovered after socket drop. Queued move reached the peer exactly once.');
      }
      assert.equal(sent.length,0);await hostShot('online');
      await open(g);await click(g,'leaveMatch');await see(h,'status','联机已结束');
      await open(h);
      await play(h,g,'local-0','human');await see(g,'step','1 / 1');
      await open(h);await click(h,'takeSeat');await see(g,'red','真人棋手');
      await open(g);await click(g,'leaveMatch');await see(h,'status','联机已结束');
      console.log('Human vs computer and changing seats during live play passed.');
      await click(g,'disconnect');await open(h);await h.locator('#shareIntro').waitFor();
      console.log('Synchronized human moves in both directions. No grant or paid calls required.');
      if(bothPacked){
        console.log('Two separate packaged copies paired, played, switched modes, disconnected successfully.');return;
      }
      await pair(h,g,6);await hostShot('host');await guestShot('guest');
      await play(h,g,'shared-0','shared-1');
      for(const p of [h,g])await see(p,'step','2 / 2');
      await open(h);await click(h,'leaveMatch');
      await see(g,'status','联机已结束');await open(g);
      const n=sent.length;assert.deepEqual(sent.slice(0,2),[0,1]);assert(n>=2&&n<=4);
      await see(g,'shareCount','剩余 '+(6-n)+' / 6');
      await click(g,'watchFriends');
      assert.match(await g.inputValue('#model1'),/DeepSeek/);assert.match(await g.inputValue('#model-1'),/Kimi/);
      await g.selectOption('#pace','600');
      await click(g,'start');await click(g,'yes');
      await see(g,'step',(6-n)+' / '+(6-n));await see(g,'notice','额度');
      await see(h,'shareCount','剩余 0 / 6');await open(g);
      await see(g,'shareCount','剩余 0 / 6');
      assert.equal(await g.isDisabled('#vsFriend'),true);
      assert.equal(sent.length,6);assert.deepEqual(onGuest,[]);
      assert.deepEqual(sent.slice(n),Array.from({length:6-n},(_,i)=>i%2));
      await click(h,'disconnect');await g.locator('#shareIntro').waitFor();
      console.log('Simulated DeepSeek vs Kimi, cross-game cap, guest with no keys, disconnect passed.',sent);
    }catch(e){
      for(const [p,shot,id] of [[h,hostShot,'hostError'],[g,guestShot,'guestError']]){
        console.log(id,await p.evaluate(()=>['shareError','pairMessage','status','step','shareState','notice'].map(i=>document.getElementById(i).textContent)));
        await shot(id);
      }
      throw e;
    }
  });
},{mock:!bothPacked}).catch(e=>{console.error(e);process.exitCode=1;});
