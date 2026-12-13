const {spawn}=require('node:child_process');
const {once}=require('node:events');
(async()=>{
  const relay=spawn('python',['-B','relay/server.py','--port','0'],{cwd:__dirname+'/..',windowsHide:true});
  relay.stderr.pipe(process.stderr);
  try{
    const output=await Promise.race([
      once(relay.stdout,'data').then(([data])=>String(data)),
      once(relay,'exit').then(()=>{throw Error('Unable to start relay. Install relay/requirements.txt');})
    ]);
    const port=output.match(/Relay ready (\d+)/)[1];
    const player=spawn(process.execPath,[__dirname+'/share.cjs'],{
      env:{...process.env,YIJING_TEST_RELAY:'ws://127.0.0.1:'+port+'/xiangqi'},
      windowsHide:true,stdio:'inherit'
    });
    const [code]=await once(player,'exit');process.exitCode=code??1;
  }finally{relay.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
