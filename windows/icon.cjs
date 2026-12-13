// Rasterize our existing game seal into a multi-resolution Windows ICO.
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tests/tools/node_modules/playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
   const page=await browser.newPage();
   const source=fs.readFileSync(path.join(__dirname,'../web/seal.svg'),'utf8');
   const sizes=[16,24,32,48,64,128,256],parts=[];
   const header=Buffer.alloc(6+16*sizes.length);
   header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
   let offset=header.length;
   for(const [i,n] of sizes.entries()){
     await page.setViewportSize({width:n,height:n});
     await page.setContent('<style>body{margin:0}svg{width:100%;height:100%}</style>'+source);
     await page.evaluate(()=>document.fonts.ready);
     const data=await page.screenshot({omitBackground:true,type:'png'});
     const start=6+16*i;
     header[start]=header[start+1]=n%256;
     header.writeUInt16LE(1,start+4);header.writeUInt16LE(32,start+6);
     header.writeUInt32LE(data.length,start+8);header.writeUInt32LE(offset,start+12);
     parts.push(data);offset+=data.length;
   }
   fs.writeFileSync(path.join(__dirname,'seal.ico'),Buffer.concat([header,...parts]));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
