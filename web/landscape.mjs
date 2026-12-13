// A deterministic ink landscape. Painted once at the display's aspect ratio.
export function landscape(canvas){
  const w=canvas.width=Math.min(3200,Math.round(innerWidth*1.45)),h=canvas.height=Math.round(w*innerHeight/innerWidth);
  const c=canvas.getContext('2d',{willReadFrequently:true}),u=h/1000;
  let seed=314159;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const tau=Math.PI*2;
  function rect(color,x=0,y=0,W=w,H=h){c.fillStyle=color;c.fillRect(x,y,W,H);}
  function circle(x,y,r,color){c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();}
  function wash(y1,y2,colors){
    const g=c.createLinearGradient(0,h*y1,0,h*y2);
    colors.forEach(([i,k])=>g.addColorStop(i,k));
    rect(g,0,y1*h,w,(y2-y1)*h);
  }
  function glow(x,y,r,color,b){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,b);circle(x,y,r,g);
  }
  function line(x,y,x2,y2,color,size){
    c.strokeStyle=color;c.lineWidth=size;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
  }
  wash(0,1,[[0,'#0c2528'],[.31,'#33605e'],[.55,'#78918a'],[.68,'#396864'],[1,'#071b20']]);
  const mx=Math.min(.113*w,.23*h),my=h*.317,mr=52*u;
  glow(mx,my,375*u,'#f6d79555','#efd6a400');
  circle(mx,my,mr,'#f5dda4');
  glow(mx,my,mr*1.4,'#ffecc277','#fff7c900');
  for(let i=0;i<85;i++){
    const x=rand()*w,y=(.195+rand()*.3)*h;
    c.save();c.translate(x,y);c.scale(1,.055+rand()*.1);
    glow(0,0,(50+rand()*255)*u,'#fff1cc18','#ffedca00');c.restore();
  }
  for(let i=0;i<18;i++){
    const y=my+mr*(.28+rand()*.72);
    line(mx-mr*(1.7+rand()),y,mx+(rand()*3-1.2)*mr,y,'#53736b44',(1+rand()*2.4)*u);
  }
  function bird(x,y,a){
    c.save();c.translate(x,y);c.rotate(rand()*.6-.2);c.scale(a,a);
    c.fillStyle='#132f31';c.beginPath();c.moveTo(-9,-4);c.quadraticCurveTo(-3,-4,0,0);c.quadraticCurveTo(5,-5,10,-3);
    c.quadraticCurveTo(4,-3.5,0,2);c.quadraticCurveTo(-4,-2,-9,-4);c.fill();c.restore();
  }
  for(const [x,y,r] of [[-70,54,.93],[-107,31,.65],[-46,28,.76],[12,55,.46],[45,71,.49],[68,60,.38]])bird(mx+x*u,my+y*u,u*r);
  function pine(x,y,size,color){
    line(x,y,x,y-size,color,.046*size);
    for(let k=1;k<10;k++){
      const v=y-size+k*size*.078,t=k*size*.026;
      c.fillStyle=color;c.beginPath();c.moveTo(x,v-size*.14);c.lineTo(x-t*(.65+rand()),v+t*.3);c.lineTo(x,v);c.lineTo(x+t*(.55+rand()),v+t*.4);c.fill();
    }
  }
  function ridge(base,amp,scale,col,trees,phase){
    const path=new Path2D(),ys=[];
    path.moveTo(0,h);
    let points=Array.from({length:13},()=>[rand(),rand()]);
    for(let x=0;x<=w;x++){
      let t=0;
      for(let i=0;i<10;i++){
        const k=x/(scale*u)*Math.pow(2,i);
        if(k%1<Math.pow(2,i)/(scale*u)){points[i].shift();points[i].push(rand());}
        const z=k%1;
        t+=((1-z)*points[i][0]+z*points[i][1]-.5)*Math.pow(.57,i);
      }
      const y=ys[x]=h*(base+amp*(t+.36*Math.sin(x/(u*125)+phase)));
      path.lineTo(x,y);
    }
    path.lineTo(w,h);path.closePath();c.fillStyle=col;c.fill(path);
    c.save();c.clip(path);
    for(let x=0;x<w;x+=1+rand()*u*4){
      const y=ys[x|0],sz=(8+rand()*115)*u;
      line(x,y-3,x-sz*.3,y+sz,rand()<.5?'#fff4bd0b':'#0217160c',1+rand()*u*5);
    }
    c.restore();
    if(trees)for(let x=0;x<w;x+=rand()*trees*u*.32+1) {
      if(rand()<.8)pine(x,ys[x|0]+2,trees*u*(.2+rand()),col);
    }
  }
  ridge(.48,.116,170,'#446762',0,.8);
  wash(.4,.595,[[0,'#a2b7a200'],[1,'#a2b7a2aa']]);
  ridge(.546,.14,200,'#315956',12,-1.72);
  wash(.46,.65,[[0,'#86a29a00'],[1,'#9db5a6cf']]);
  ridge(.652,.14,240,'#1e4141',24,-1.1);
  wash(.58,.703,[[0,'#5e837600'],[1,'#547a70c9']]);
  wash(.7,1,[[0,'#698b7f'],[.25,'#325f59'],[1,'#0a262a']]);
  for(let i=0;i<2400;i++){
    const x=rand()*w,y=h*(.703+rand()*.297);
    line(x,y,x+u*rand()*54,y,rand()>.5?'#e2e7af19':'#0a363521',u*rand()*2);
  }
  for(let i=0;i<160;i++){
    const x=mx+(rand()-rand())*u*74,y=h*(.7+rand()*.135);
    line(x,y,x+rand()*u*28,y,'#ffe7a144',rand()*u*2);
  }
  function junk(x,y,scale){
    c.save();c.translate(x,y);c.scale(scale,scale);
    c.fillStyle='#0a2526';c.beginPath();c.moveTo(-51,-9);c.quadraticCurveTo(-12,-1,48,-12);c.lineTo(35,0);c.lineTo(-38,0);c.fill();
    line(0,-6,0,-80,'#132b2a',1.8);
    c.beginPath();c.moveTo(-2,-77);c.quadraticCurveTo(-24,-67,-29,-14);c.lineTo(-2,-17);c.fillStyle='#1f3834';c.fill();
    c.beginPath();c.moveTo(3,-65);c.quadraticCurveTo(24,-51,24,-20);c.lineTo(3,-18);c.fill();
    for(let k=0;k<5;k++)line(-1,-23-k*10,-27+k*2,-19-k*10,'#728371',.7);
    rect('#f5cf83',-31,-11,3,4);rect('#f5cf83',-24,-11,3,4);
    for(let i=0;i<22;i++){const a=rand()*36;line(-a,rand()*10,a,rand()*10,'#0d303054',1);}
    c.restore();
  }
  junk(mx+13*u,h*.768,.65*u);
  ridge(.99,.23,200,'#0b292a',42,-1.22);
  ridge(1.07,.28,245,'#081f21',58,-1.86);
  wash(.78,1,[[0,'#02111200'],[1,'#031212bc']]);
  const g=c.createRadialGradient(w*.45,h*.51,0,w*.5,h*.5,Math.hypot(w*.5,h*.5));
  g.addColorStop(0,'#02171400');g.addColorStop(.63,'#02171408');g.addColorStop(1,'#0111139e');rect(g);
  const img=c.getImageData(0,0,w,h);
  for(let i=0;i<img.data.length;i+=4){
    const noise=(rand()-.5)*10;
    for(let j=0;j<3;j++)img.data[i+j]+=noise;
  }
  c.putImageData(img,0,0);
}
