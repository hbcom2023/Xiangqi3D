import * as T from './vendor/three.module.min.js';
import {face,boardMap,timber,softShadow,surface,W,H} from './materials.mjs';
import {file,rank} from './rules.mjs';
export function createScene(canvas,onPick){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.1,120);
  const light=new T.DirectionalLight(0xfff3df,2.24);
  light.position.set(-5,10,-4);light.castShadow=true;
  light.shadow.mapSize.set(2048,2048);
  Object.assign(light.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.1,far:32});
  light.shadow.normalBias=.009;light.shadow.bias=-.0002;
  const fill=new T.DirectionalLight(0xffe5cf,.75);fill.position.set(3,4,6);
  scene.add(light,fill,new T.HemisphereLight(0xfffbf2,0xffdfcc,1.44));
  const render=()=>renderer.render(scene,camera);
  const tex=c=>{
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
  };
  const material=arg=>new T.MeshStandardMaterial(arg);
  const wood=material({map:tex(timber([100,47,28],1.18)),roughness:.36});
  const dark=material({color:0x4a1e11,roughness:.52});
  const brass=material({color:0xe4b467,metalness:.32,roughness:.4});
  function mesh(parent,geometry,mat,y,x=0,z=0){
    const item=new T.Mesh(geometry,mat);
    item.position.set(x,y,z);parent.add(item);
    return item;
  }
  function slab(w,h,top,depth,bevel,mat){
    const p=new T.Shape(),x=w/2,z=h/2,r=.093;
    p.moveTo(-x+r,-z);p.lineTo(x-r,-z);p.quadraticCurveTo(x,-z,x,-z+r);
    p.lineTo(x,z-r);p.quadraticCurveTo(x,z,x-r,z);p.lineTo(-x+r,z);
    p.quadraticCurveTo(-x,z,-x,z-r);p.lineTo(-x,-z+r);p.quadraticCurveTo(-x,-z,-x+r,-z);
    const geo=new T.ExtrudeGeometry(p,{depth,bevelSegments:4,bevelSize:bevel,bevelThickness:bevel});
    geo.rotateX(-Math.PI/2);
    if(mat===wood){
      const pos=geo.attributes.position,uv=geo.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setXY(i,pos.getX(i)/10+.5,pos.getZ(i)/11+.5+pos.getY(i)*.6);
    }
    return mesh(scene,geo,mat,top-depth-bevel);
  }
  slab(9.77,10.77,-.29,.1,.048,dark);
  slab(9.83,10.83,-.265,.02,.014,brass);
  slab(9.8,10.8,.01,.205,.058,wood);
  slab(9.65,10.65,.018,.01,.005,brass);
  slab(9.60,10.60,.021,.01,.005,wood);
  slab(9.40,10.40,.024,.01,.006,brass);
  slab(9.37,10.37,.028,.01,.004,dark);
  const horizontal=(w,h=w)=>new T.PlaneGeometry(w,h).rotateX(-Math.PI/2);
  const board=mesh(scene,horizontal(W,H),material({map:tex(boardMap()),roughness:.61}),.031);
  board.receiveShadow=true;
  const bases=new T.Group(),stoneGroup=new T.Group(),indicators=new T.Group();
  scene.add(bases,stoneGroup,indicators);
  const sideMat=material({map:tex(timber([214,159,91],.8)),roughness:.35});
  const trim=material({color:0x935426,roughness:.56});
  const body=new T.LatheGeometry([[.001,.004],[.353,.004],[.393,.014],[.415,.04],[.418,.06],[.415,.072],[.416,.087],[.414,.158],[.42,.183],[.419,.202],[.411,.222],[.397,.236],[.381,.241],[.364,.232],[.36,.22]].map(([a,b])=>new T.Vector2(a,b)),72);
  const band=new T.TorusGeometry(.416,.0055,8,72).rotateX(Math.PI/2);
  const top=new T.CircleGeometry(.366,80).rotateX(-Math.PI/2);
  const shadow=horizontal(1.18),shadowMat=new T.MeshBasicMaterial({map:tex(softShadow()),transparent:true,depthWrite:false,opacity:.74});
  const painted=new Map(),pieces=[],targets=[];
  const cursor=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),-.032);
  let flipped=false,angle=24,rotation=0,state,anim=0,rotAnim=0;
  const pos=i=>new T.Vector3((file(i)-4)*(flipped?-1:1),.038,(rank(i)-4.5)*(flipped?-1:1));
  function piece(p,i){
    if(!painted.has(p))painted.set(p,material({map:tex(face(p)),roughness:.48}));
    const group=new T.Group();group.position.copy(pos(i));stoneGroup.add(group);
    const core=mesh(group,body,sideMat,0);
    core.castShadow=true;core.receiveShadow=true;
    mesh(group,band,trim,.074);
    const lid=mesh(group,top,painted.get(p),.224);
    lid.receiveShadow=true;
    lid.userData.i=core.userData.i=i;
    targets.push(lid,core);
    const shade=mesh(bases,shadow,shadowMat,.035,group.position.x+.028,group.position.z+.04);
    pieces[i]={group,shade};
  }
  function labels(){
    const c=surface(1800,72);c.textAlign='center';c.textBaseline='middle';
    c.font='bold 40px KaiTi, serif';c.fillStyle='#522a12';
    const texts=['１２３４５６７８９','九八七六五四三二一'];
    const list=[];
    for(let i=0;i<2;i++){
      c.clearRect(0,0,1800,72);
      for(let j=0;j<9;j++)c.fillText(texts[i][j],j*200+100,38);
      const copy=surface(1800,72);copy.drawImage(c.canvas,0,0);
      list.push(mesh(scene,horizontal(9,.36),new T.MeshBasicMaterial({map:tex(copy.canvas),transparent:true,depthWrite:false}),.034,0,0));
    }
    return list;
  }
  const ranks=labels();
  const markGeom=new Map(),markMat=new Map();
  function mark(i,style,color){
    if(!markGeom.has(style)){
      const [a,b]=({dot:[0,.113],ring:[.434,.489],last:[.437,.463],origin:[.116,.154],outer:[.109,.14]})[style];
      markGeom.set(style,new T.RingGeometry(a,b,64).rotateX(-Math.PI/2));
    }
    if(!markMat.has(color))markMat.set(color,new T.MeshBasicMaterial({color}));
    const {x,z}=pos(i);
    mesh(indicators,markGeom.get(style),markMat.get(color),.046,x,z);
  }
  function sync(data){
    state=data;cancelAnimationFrame(anim);
    const {b,selected=-1,available=[],last,hint,check=-1}=data;
    stoneGroup.clear();bases.clear();indicators.clear();pieces.length=0;targets.length=0;
    ranks[0].position.z=ranks[1].position.z=5.026;
    ranks[0].visible=flipped;ranks[1].visible=!flipped;
    for(let i=0;i<90;i++)if(b[i])piece(b[i],i);
    if(last&&selected<0&&!hint){mark(last.from,'origin',0x973e18);mark(last.to,'last',0xb54f16);}
    if(check>=0)mark(check,'ring',0xed2f18);
    if(hint){mark(hint.from,'ring',0x006b63);mark(hint.to,'ring',0x00867b);}
    if(selected>=0){
      pieces[selected].group.position.y+=.135;
      mark(selected,'ring',0xffed8a);
      for(const m of available){
        if(m.take)mark(m.to,'ring',0xc6210c);
        else {mark(m.to,'dot',0x006253);mark(m.to,'outer',0xffe9a1);}
      }
    }
    render();
  }
  function fly(m,done){
    const {group,shade}=pieces[m.from],dest=pos(m.to),start=group.position.clone(),taken=pieces[m.to];
    const begin=performance.now(),dur=matchMedia('(prefers-reduced-motion: reduce)').matches?1:285;
    function frame(t){
      const a=Math.max(0,Math.min(1,(t-begin)/dur)),q=a*a*(3-2*a);
      group.position.lerpVectors(start,dest,q);
      group.position.y+=Math.sin(a*Math.PI)*.39;
      group.rotation.z=Math.sin(a*Math.PI)*.07;
      shade.position.set(group.position.x+.028,.035,group.position.z+.04);
      if(taken&&a>.6){taken.group.scale.setScalar(Math.max(0,(1-a)*2.5));taken.shade.visible=false;}
      render();
      if(a<1)anim=requestAnimationFrame(frame);else done();
    }
    anim=requestAnimationFrame(frame);
  }
  function fit(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<1||h<1)return;
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    const a=angle*Math.PI/180,d=angle<2?42:28;
    camera.position.set(Math.sin(rotation)*d*Math.sin(a),Math.cos(a)*d,Math.cos(rotation)*d*Math.sin(a));
    camera.lookAt(0,0,0);camera.updateMatrixWorld();
    let left=1,right=-1,bottom=1,up=-1;
    for(const x of [-5,5])for(const z of [-5.5,5.5])for(const y of [-.46,.31]){
      const v=new T.Vector3(x,y,z).project(camera);
      left=Math.min(left,v.x);right=Math.max(right,v.x);up=Math.max(up,v.y);bottom=Math.min(bottom,v.y);
    }
    const s=1.974/Math.max(right-left,up-bottom),e=camera.projectionMatrix.elements;
    e[0]*=s;e[5]*=s;e[8]=s*(left+right)/2;e[9]=s*(bottom+up)/2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    render();
  }
  function resize(){
    renderer.setPixelRatio(Math.min(2,Math.max(devicePixelRatio,1.45),2600/Math.max(canvas.clientHeight,1)));
    renderer.setSize(Math.max(canvas.clientWidth,1),Math.max(canvas.clientHeight,1),false);
    fit();
  }
  function pick(e){
    const r=canvas.getBoundingClientRect();
    cursor.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const hit=cursor.intersectObjects(targets,false)[0];
    if(hit)return hit.object.userData.i;
    const v=cursor.ray.intersectPlane(plane,new T.Vector3());
    if(!v)return -1;
    const x=Math.round((flipped?-1:1)*v.x+4),y=Math.round((flipped?-1:1)*v.z+4.5);
    return x>=0&&x<=8&&y>=0&&y<=9?y*9+x:-1;
  }
  let drag=null;
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,angle,rotation,rot:e.button===2||e.shiftKey,i:pick(e)};
  };
  canvas.onpointermove=e=>{
    if(!drag){canvas.style.cursor=pick(e)<0?'default':'pointer';return;}
    if(!drag.rot)return;
    angle=Math.max(1,Math.min(52,drag.angle+(e.clientY-drag.y)*.25));
    rotation=Math.max(-.57,Math.min(.57,drag.rotation+(e.clientX-drag.x)*.004));
    fit();
  };
  canvas.onpointercancel=()=>drag=null;
  canvas.onpointerup=e=>{
    if(!drag)return;
    const d=drag;drag=null;
    if(d.rot)return;
    const i=pick(e);
    onPick(i,i!==d.i&&Math.hypot(d.x-e.clientX,d.y-e.clientY)>8?d.i:-1);
  };
  function cameraView(deg){
    cancelAnimationFrame(rotAnim);
    const from=angle,r=rotation,t0=performance.now();
    function step(t){
      const q=1-Math.pow(1-Math.max(0,Math.min(1,(t-t0)/330)),3);
      angle=from+q*(deg-from);rotation=r*(1-q);fit();
      if(q<1)rotAnim=requestAnimationFrame(step);
    }
    rotAnim=requestAnimationFrame(step);
  }
  new ResizeObserver(resize).observe(canvas);resize();
  return {sync,fly,cameraView,flip(v=!flipped){flipped=v;if(state)sync(state);}};
}
