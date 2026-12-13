const assert=require('node:assert/strict');
const test=require('./screen.cjs');
test(async(p,shot)=>{
  const click=id=>p.locator('#'+id).click();
  const see=async(id,part)=>p.waitForFunction(([id,part])=>document.getElementById(id).textContent.includes(part),[id,part],{timeout:20000});
  const piece=async(x,y)=>p.mouse.click(x,y);
  await p.locator('#loading').waitFor({state:'hidden'});
  await p.evaluate(()=>{
    const connect=AudioNode.prototype.connect;
    window.samples=0;
    AudioNode.prototype.connect=function(target,...args){
      if(target instanceof AudioDestinationNode&&!window.audioProbe){
        const meter=window.audioProbe=this.context.createAnalyser();
        connect.call(this,meter);
        const buf=new Float32Array(meter.fftSize);
        setInterval(()=>{meter.getFloatTimeDomainData(buf);if(buf.some(v=>Math.abs(v)>.001))window.samples++;},6);
      }
      return connect.call(this,target,...args);
    };
  });
  await click('sound');await see('sound','静音');await click('sound');
  await p.waitForTimeout(200);console.log('Audio context and samples',await p.evaluate(()=>[window.audioProbe?.context.state,window.samples]));
  await p.waitForFunction(()=>window.samples>0);
  console.log('Captured non-silent synthesized game audio.');
  await piece(389,584);await shot('selected');
  await piece(616,586);await see('status','轮到你了');await see('step','2 / 2');
  await see('history','炮八平五');await shot('played');
  await click('hint');await see('status','轮到你了');
  await click('home');await see('step','0 / 2');await click('next');await see('step','1 / 2');await click('end');
  await click('pause');
  const download=p.waitForEvent('download');await click('save');assert.match((await download).suggestedFilename(),/棋谱/);
  await click('undo');await see('step','0 / 0');
  await click('view');await p.waitForTimeout(900);await click('flip');await shot('angle');
  await click('view');await p.waitForTimeout(900);await shot('low');
  await click('view');await p.waitForTimeout(1000);
  await click('new');await click('two');await click('start');await see('mode','双人');
  await p.mouse.move(389,584);await p.mouse.down();await p.mouse.move(616,586,{steps:7});await p.mouse.up();
  await see('step','1 / 1');
  await click('new');await click('duel');await shot('match');
  await click('start');await see('setupError','密钥');
  await click('toKeys');await shot('keys');
  const providers=[];let fault=false;
  await p.route('**/api/models',route=>route.fulfill({json:{models:['model-a','model-b']}}));
  await p.route('**/api/move',async route=>{
    let data=route.request().postDataJSON();
    providers.push(data.provider);
    if(fault)return route.fulfill({status:400,json:{error:'模型响应超时，请重试或切换模型。'}});
    assert.ok(data.legal.length);assert.ok(!data.key);
    await route.fulfill({json:{move:data.legal[1],tokens:300}});
  });
  for(const n of [0,1]){
    const row=p.locator('.keyrow').nth(n);
    await row.locator('input').fill('test-placeholder');await row.locator('button').first().click();
    await see('keyStatus',n===0?'DeepSeek':'Kimi');
  }
  await click('finishKeys');await p.locator('#keys').waitFor({state:'hidden'});await p.locator('#limit').fill('2');assert.equal(await p.inputValue('#limit'),'2');await p.selectOption('#pace','600');
  await click('start');await click('yes');await see('notice','上限');await see('step','2 / 2');
  assert.deepEqual(providers,['deepseek','kimi']);await shot('duel');
  await click('red');await p.locator('#limit').fill('3');await click('apply');await see('notice','上限');
  await see('step','3 / 3');assert.equal(providers.length,3);
  fault=true;p.expectModel400='move';
  await click('red');await p.locator('#limit').fill('5');await click('apply');await see('notice','超时');await see('status','已暂停');
  assert.equal(await p.innerText('#step'),'3 / 3');assert.equal(providers.length,4);
  await click('new');await click('two');await p.selectOption('#kind1','local');await p.selectOption('#kind-1','local');
  await click('start');await click('yes');await see('step','2 / 2');await click('pause');await see('status','已暂停');
  const count=await p.innerText('#step');await p.waitForTimeout(2100);assert.equal(await p.innerText('#step'),count);
  await click('red');await click('solo');await click('swap');await click('start');await click('yes');await see('step','1 / 1');
  await click('resign');await click('yes');await see('status','红方胜');
  console.log('Passed human, local AI, 2-player, replay, audio controls, drag, hint, export, undo, rotation, model vs model (mock), cap, pause, swap, resign.');
}).catch(e=>{console.error(e);process.exitCode=1;});
