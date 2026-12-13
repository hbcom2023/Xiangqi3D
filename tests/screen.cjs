const {chromium}=require('./tools/node_modules/playwright-core');
const {spawn}=require('node:child_process'),fs=require('node:fs');
const dir=__dirname+'/results';
fs.mkdirSync(dir,{recursive:true});
async function test(run,options={}){
  const packed=options.exe||(!options.mock&&process.env.YIJING_EXE);
  const cleanEnv={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,PATH:process.env.SystemRoot+'\\System32',TEMP:process.env.TEMP,TMP:process.env.TMP,LOCALAPPDATA:dir};
  const service=packed?spawn(packed,['--test'],{cwd:dir,env:cleanEnv,windowsHide:true}):
    spawn('python',['-B',options.mock?'tests/mock_platforms.py':'game.py','--test'],{cwd:__dirname+'/..',windowsHide:true});
  service.stderr.on('data',buf=>console.error(buf.toString()));
  let browser,url;
  try{
    url=await new Promise((res,rej)=>{
      const timeout=setTimeout(()=>rej(Error('No test service after 20 seconds')),20000);
      service.stdout.once('data',b=>{clearTimeout(timeout);res(b.toString().trim());});
      service.once('exit',code=>{clearTimeout(timeout);rej(Error('service exited '+code));});
      service.on('error',rej);
    });
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling'],timeout:25000});
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    let errors=[];
    page.on('console',m=>{
      if(page.expectModel400&&m.location().url.endsWith('/api/'+page.expectModel400)&&m.text().includes('400 (Bad Request)')){
        page.expectModel400=false;console.log('Expected simulated model error (400)');return;
      }
      if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,320));if(m.type()==='error')errors.push(m.text());});
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    page.setDefaultTimeout(12000);
    await page.goto(url);
    await page.waitForTimeout(800);
    const shot=async name=>{await page.waitForTimeout(450);await page.screenshot({path:dir+'/'+name+'.jpg',quality:92,fullPage:true,timeout:25000})};
    await run(page,shot,browser,url);
    if(errors.length)throw Error('Browser errors '+errors.length);
  }finally{
    await browser?.close();
    if(packed&&url){
      const u=new URL(url);
      await fetch(u.origin+'/api/exit',{method:'POST',headers:{'Content-Type':'application/json',Origin:u.origin,'X-Game':u.hash.slice(1)},body:'{}'}).catch(()=>{});
    }else service.kill();
  }
}
module.exports=test;
if(require.main===module)test(async(page,shot)=>{
 console.log(await page.locator('body').innerText());await shot('start');
 for(const [width,height] of [[1280,720],[1920,1080],[390,844]]){
  await page.setViewportSize({width,height});await shot('size'+width);
 }
}).catch(e=>{console.error(e);process.exitCode=1;});
