// Hand-controlled physics play: "tower" (block tower + balls on the ground) and "room" (pen, ball, cubes, mirror)
import * as THREE from './lib/three.module.min.js';
import * as CANNON from './lib/cannon-es.js';
import {GLTFLoader} from './lib/GLTFLoader.js';
export function createGame(root, onExit){
  const canvas=document.createElement('canvas'); canvas.className='gcv'; root.appendChild(canvas);
  const ui=document.createElement('div'); ui.className='gui'; ui.innerHTML=`<div class="gscore" id="gsc"><b>🧱</b> <span id="gs">0</span>/<span id="gt">0</span></div><div class="gmsg" id="gm"></div><div class="gbtns"><span data-tap id="grs">إعادة</span><span data-tap id="gex">خروج</span></div>`;
  root.appendChild(ui);
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'}); renderer.setPixelRatio(1); renderer.setClearColor(0,0);
  const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(60,1,0.05,60);
  scene.add(new THREE.HemisphereLight(0xffffff,0x556070,1.5)); const dl=new THREE.DirectionalLight(0xffffff,2); dl.position.set(2,5,3); scene.add(dl);
  const world=new CANNON.World({gravity:new CANNON.Vec3(0,-9.8,0)}); world.allowSleep=true; world.solver.iterations=8;
  const mat=new CANNON.Material('m'); world.addContactMaterial(new CANNON.ContactMaterial(mat,mat,{friction:0.5,restitution:0.25}));
  const ground=new CANNON.Body({mass:0,shape:new CANNON.Plane(),material:mat}); ground.quaternion.setFromEuler(-Math.PI/2,0,0); world.addBody(ground);
  const gs=ui.querySelector('#gs'), gt=ui.querySelector('#gt'), gmsg=ui.querySelector('#gm'), gsc=ui.querySelector('#gsc');
  const cols=[0xff9a3c,0xff6b6b,0xffd24d,0x4dd2ff,0x7be07b,0xb58bff];
  let mode='tower', blocks=[], items=[], statics=[], extra=[], held=[null,null], score=0, total=0, over=false;
  let BASE=new THREE.Vector3(0,1.5,3.5);
  // ---------- avatar + mirror (room) ----------
  let avatar=null, mirror=null, mirrorCam=null, rt=null, strokes=[], curStroke=null, inkN=0;
  const mirrorCenter=new THREE.Vector3(0,1.25,-0.5), MW=2.2, MH=1.7;
  function setLayer(o,l){ o.traverse(c=>{c.layers.set(l);}); }
  function limb(){ const m=new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,10),new THREE.MeshStandardMaterial({color:0xcfd6e4,roughness:.6})); return m; }
  function placeLimb(m,a,b,r){ const d=new THREE.Vector3().subVectors(b,a); const L=d.length()||0.001; m.position.copy(a).addScaledVector(d,0.5); m.scale.set(r,L,r); m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()); }
  function buildAvatar(){
    const g=new THREE.Group(); const sk=new THREE.MeshStandardMaterial({color:0xd9a98b,roughness:.7}), cl=new THREE.MeshStandardMaterial({color:0x3a7bd5,roughness:.8});
    const head=new THREE.Mesh(new THREE.SphereGeometry(0.11,16,12),sk); const torso=limb(); torso.material=cl; const hip=limb(); hip.material=new THREE.MeshStandardMaterial({color:0x2d3550});
    const lg=[limb(),limb(),limb(),limb()]; lg.forEach(l=>l.material=new THREE.MeshStandardMaterial({color:0x2d3550}));
    const arms=[[limb(),limb()],[limb(),limb()]]; arms.forEach(p=>p.forEach(l=>l.material=cl));
    const hands=[new THREE.Mesh(new THREE.SphereGeometry(0.05,10,8),sk),new THREE.Mesh(new THREE.SphereGeometry(0.05,10,8),sk)];
    [head,torso,hip,...lg,...arms[0],...arms[1],...hands].forEach(o=>g.add(o)); setLayer(g,1); scene.add(g);
    avatar={g,head,torso,hip,lg,arms,hands,rest:[new THREE.Vector3(),new THREE.Vector3()]};
  }
  function ik(sh,hd,out,up){ // two-bone arm: returns elbow
    const U=0.29,F=0.27; const d=new THREE.Vector3().subVectors(hd,sh); let L=d.length(); const max=U+F-0.01; if(L>max){ d.setLength(max); L=max; hd.copy(sh).add(d); }
    const a=(U*U-F*F+L*L)/(2*L); const h=Math.sqrt(Math.max(0,U*U-a*a)); const mid=new THREE.Vector3().copy(sh).addScaledVector(d,a/L);
    const side=new THREE.Vector3().crossVectors(d,up).normalize(); const pole=new THREE.Vector3().crossVectors(side,d).normalize().multiplyScalar(-1);
    return mid.addScaledVector(pole,h).addScaledVector(out,0.0);
  }
  const _r=new THREE.Vector3(), _u=new THREE.Vector3(0,1,0), _f=new THREE.Vector3();
  function updateAvatar(inputs,camYaw){
    if(!avatar)return; const A=avatar; const p=cam.position;
    _f.set(-Math.sin(camYaw),0,-Math.cos(camYaw)); _r.set(Math.cos(camYaw),0,-Math.sin(camYaw));
    const head=new THREE.Vector3(p.x,p.y-0.05,p.z).addScaledVector(_f,0.02); A.head.position.copy(head);
    const neck=head.clone().add(new THREE.Vector3(0,-0.12,0)); const chest=neck.clone().add(new THREE.Vector3(0,-0.1,0)); const hipP=new THREE.Vector3(p.x,p.y-0.75,p.z);
    placeLimb(A.torso,chest,hipP,0.16); placeLimb(A.hip,hipP,hipP.clone().add(new THREE.Vector3(0,-0.1,0)),0.17);
    const floorY=0; for(let i=0;i<2;i++){ const hp=hipP.clone().addScaledVector(_r,i?0.09:-0.09); const kn=hp.clone().add(new THREE.Vector3(0,-0.42,0)).addScaledVector(_f,0.02); const ft=new THREE.Vector3(hp.x,floorY+0.03,hp.z); placeLimb(A.lg[i*2],hp,kn,0.07); placeLimb(A.lg[i*2+1],kn,ft,0.06); }
    for(let i=0;i<2;i++){
      const sgn=i?1:-1; const sh=chest.clone().addScaledVector(_r,sgn*0.2).add(new THREE.Vector3(0,-0.04,0));
      let hd; const inp=inputs[i];
      if(inp&&inp.vis){ _tmp.setFromCamera({x:inp.pt[0]/innerWidth*2-1,y:-(inp.pt[1]/innerHeight*2-1)},cam); hd=_tmp.ray.at(0.6,new THREE.Vector3()); if(hd.y>head.y-0.1&&false)hd.y=head.y-0.1; }
      else hd=sh.clone().addScaledVector(_r,sgn*0.06).add(new THREE.Vector3(0,-0.5,0)).addScaledVector(_f,0.05);
      A.rest[i].lerp(hd,0.5); hd=A.rest[i].clone(); const el=ik(sh,hd,_r,_u); if(el.y<sh.y-0.6)el.y=sh.y-0.6;
      placeLimb(A.arms[i][0],sh,el,0.045); placeLimb(A.arms[i][1],el,hd,0.04); A.hands[i].position.copy(hd);
    }
  }
  const _tmp=new THREE.Raycaster();
  function buildMirror(){
    rt=new THREE.WebGLRenderTarget(320,248); mirrorCam=new THREE.PerspectiveCamera(60,MW/MH,0.05,40); mirrorCam.layers.enable(1);
    const geo=new THREE.PlaneGeometry(MW,MH); const uv=geo.attributes.uv; for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i));
    mirror=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:rt.texture})); mirror.position.copy(mirrorCenter); mirror.position.z=-0.49; scene.add(mirror);
    const fm=new THREE.MeshStandardMaterial({color:0x8a6a3c});
    [[MW+0.2,0.1,0,MH/2+0.05],[MW+0.2,0.1,0,-MH/2-0.05],[0.1,MH,MW/2+0.05,0],[0.1,MH,-MW/2-0.05,0]].forEach(b=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(b[0],b[1],0.04),fm); m.position.set(b[2],mirrorCenter.y+b[3],-0.52); scene.add(m); extra.push(m); });
  }
  function renderMirror(){
    const c=cam.position; const d=(c.z-(-0.5)); if(d<0.3)return;
    mirrorCam.position.set(c.x,c.y,-1-c.z); mirrorCam.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI); mirrorCam.updateMatrixWorld(true);
    const n=0.05, dist=d, ex=(x)=>x; // window edges in mirrorCam local space (local +x = world -x)
    const l=(c.x-MW/2-c.x), r=(c.x+MW/2-c.x); // local x of window relative to cam: world X -> local -(X-cx); window X in [-MW/2,MW/2]
    const lx0=-( MW/2-c.x), lx1=-(-MW/2-c.x);
    const ty=(mirrorCenter.y+MH/2-c.y), by=(mirrorCenter.y-MH/2-c.y);
    mirrorCam.projectionMatrix.makePerspective(lx0*n/dist,lx1*n/dist,ty*n/dist,by*n/dist,n,40); mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
    mirror.visible=false; renderer.setClearColor(0xdfe9f2,1); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene,mirrorCam); renderer.setRenderTarget(null); renderer.setClearColor(0,0); mirror.visible=true;
  }
  // ---------- Kenney CC0 models ----------
  const GL=new GLTFLoader(), kcache={}; let token=0;
  function kload(key){ return kcache[key]||(kcache[key]=new Promise(res=>GL.load('./models/k/'+key+'.glb',gg=>res(gg.scene),undefined,()=>res(null)))); }
  async function kspawn(key,dim,pos,opt){ // opt: {dyn,mass,ry,deco}
    const my=token; const src=await kload(key); if(!src||my!==token)return null;
    const m=src.clone(true); const b=new THREE.Box3().setFromObject(m); const sz=b.getSize(new THREE.Vector3()); const s=dim/Math.max(sz.x,sz.y,sz.z); m.scale.multiplyScalar(s);
    b.setFromObject(m); const c=b.getCenter(new THREE.Vector3()); m.position.sub(c); const grp=new THREE.Group(); grp.add(m); const half=sz.clone().multiplyScalar(s/2);
    scene.add(grp);
    if(opt&&opt.dyn){ const body=new CANNON.Body({mass:opt.mass||0.5,shape:new CANNON.Box(new CANNON.Vec3(half.x*0.9,half.y*0.9,half.z*0.9)),material:mat,position:new CANNON.Vec3(pos[0],pos[1]+half.y,pos[2]),linearDamping:.03,angularDamping:.3,allowSleep:true}); if(opt.ry)body.quaternion.setFromEuler(0,opt.ry,0); world.addBody(body);
      const it={mesh:grp,body,kind:'model',pick:dim*0.5,state:'idle',t:0,hist:[],home:body.position.clone()}; items.push(it); return it; }
    grp.position.set(pos[0],pos[1]+half.y,pos[2]); if(opt&&opt.ry)grp.rotation.y=opt.ry; extra.push(grp); return grp;
  }
  // ---------- builders ----------
  function clear(){ token++; [...blocks,...items].forEach(o=>{scene.remove(o.mesh);world.removeBody(o.body);}); statics.forEach(o=>{scene.remove(o.mesh);if(o.body)world.removeBody(o.body);}); extra.forEach(m=>scene.remove(m)); strokes.forEach(s=>scene.remove(s.line)); if(avatar){scene.remove(avatar.g);avatar=null;} if(mirror){scene.remove(mirror);mirror=null;} blocks=[];items=[];statics=[];extra=[];strokes=[];curStroke=null;held=[null,null]; }
  function addBlock(x,y,z,i,sx=.5,sy=.32,sz=.5){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),new THREE.MeshStandardMaterial({color:cols[i%cols.length],roughness:.45})); scene.add(mesh);
    const body=new CANNON.Body({mass:1,shape:new CANNON.Box(new CANNON.Vec3(sx/2,sy/2,sz/2)),material:mat,position:new CANNON.Vec3(x,y,z),sleepSpeedLimit:0.3,sleepTimeLimit:0.5,allowSleep:true,linearDamping:.05,angularDamping:.05}); body.sleep(); world.addBody(body);
    blocks.push({mesh,body,x0:x,y0:y,z0:z}); return blocks[blocks.length-1];
  }
  function addItem(kind,x,y,z,color){
    let mesh,shape,pick=0.2,mass=1.5,tag=kind;
    if(kind==='ball'){ mesh=new THREE.Mesh(new THREE.SphereGeometry(0.15,16,12),new THREE.MeshStandardMaterial({color,roughness:.3,metalness:.1})); shape=new CANNON.Sphere(0.15); mass=2; }
    else if(kind==='cube'){ mesh=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.22,0.22),new THREE.MeshStandardMaterial({color,roughness:.5})); shape=new CANNON.Box(new CANNON.Vec3(.11,.11,.11)); mass=1.2; }
    else { mesh=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.012,0.2,8),new THREE.MeshStandardMaterial({color:0xffd24d,roughness:.4})); mesh.geometry.rotateX(Math.PI/2); const tip=new THREE.Mesh(new THREE.ConeGeometry(0.012,0.04,8),new THREE.MeshStandardMaterial({color:0x222222})); tip.rotation.x=-Math.PI/2; tip.position.z=-0.12; mesh.add(tip); shape=new CANNON.Box(new CANNON.Vec3(.012,.012,.1)); mass=0.1; pick=0.12; }
    scene.add(mesh); const body=new CANNON.Body({mass,shape,material:mat,position:new CANNON.Vec3(x,y,z),linearDamping:.02,angularDamping:.2,allowSleep:true}); world.addBody(body);
    const it={mesh,body,kind,pick,state:'idle',t:0,hist:[],home:new CANNON.Vec3(x,y,z),color}; items.push(it); return it;
  }
  function addStatic(mesh,body){ scene.add(mesh); if(body)world.addBody(body); statics.push({mesh,body}); }
  function boxStatic(sx,sy,sz,x,y,z,color,op){ const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),new THREE.MeshStandardMaterial({color,roughness:.8,transparent:!!op,opacity:op||1})); mesh.position.set(x,y,z); const body=new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(sx/2,sy/2,sz/2)),material:mat,position:new CANNON.Vec3(x,y,z)}); addStatic(mesh,body); }
  function build(){
    clear(); score=0; over=false;
    if(mode==='tower'){
      BASE.set(0,1.5,3.5); gsc.style.display=''; gmsg.textContent='انظر للأرض، اقرص كرة، وارمِها بحركة يدك نحو البرج';
      const g=new THREE.Mesh(new THREE.CircleGeometry(9,32),new THREE.MeshStandardMaterial({color:0x3b6e4f,roughness:1,transparent:true,opacity:0.6})); g.rotation.x=-Math.PI/2; scene.add(g); extra.push(g);
      for(let row=0;row<7;row++) for(let c=0;c<4;c++) addBlock(-0.75+c*0.5+(row%2?0:-0.25)+0.25,0.16+row*0.32+0.001,-1.2,row*4+c);
      const bc=[0xff5a5a,0xffd24d,0x4dd2ff,0x7be07b,0xb58bff,0xff9a3c]; for(let i=0;i<6;i++) addItem('ball',-1.25+i*0.5,0.16,2.0+(i%2)*0.3,bc[i]);
      total=blocks.length; gt.textContent=total; gs.textContent=0;
    } else {
      BASE.set(0,1.5,1.6); gsc.style.display='none'; gmsg.textContent='ارفع القلم وارسم في الهواء، والعب بالكرة والمكعبات، وانظر للمرآة لترى نفسك';
      const fl=new THREE.Mesh(new THREE.PlaneGeometry(6,7),new THREE.MeshStandardMaterial({color:0xb08a5a,roughness:.9})); fl.rotation.x=-Math.PI/2; fl.position.set(0,0.001,1.5); scene.add(fl); extra.push(fl);
      const wallC=0xe8e2d6; const w1=new THREE.Mesh(new THREE.PlaneGeometry(6,3),new THREE.MeshStandardMaterial({color:wallC})); w1.position.set(0,1.5,-0.55); scene.add(w1); extra.push(w1);
      const w2=new THREE.Mesh(new THREE.PlaneGeometry(7,3),new THREE.MeshStandardMaterial({color:wallC})); w2.position.set(-3,1.5,1.5); w2.rotation.y=Math.PI/2; scene.add(w2); extra.push(w2);
      const w3=new THREE.Mesh(new THREE.PlaneGeometry(7,3),new THREE.MeshStandardMaterial({color:wallC})); w3.position.set(3,1.5,1.5); w3.rotation.y=-Math.PI/2; scene.add(w3); extra.push(w3);
      const w4=new THREE.Mesh(new THREE.PlaneGeometry(6,3),new THREE.MeshStandardMaterial({color:wallC})); w4.position.set(0,1.5,4.5); w4.rotation.y=Math.PI; scene.add(w4); extra.push(w4);
      boxStatic(1.0,0.06,0.7,1.1,0.8,0.7,0x7a5230); boxStatic(0.06,0.8,0.06,0.65,0.4,0.4,0x5a3a20); boxStatic(0.06,0.8,0.06,1.55,0.4,0.4,0x5a3a20); boxStatic(0.06,0.8,0.06,0.65,0.4,1.0,0x5a3a20); boxStatic(0.06,0.8,0.06,1.55,0.4,1.0,0x5a3a20);
      addItem('pen',0.9,0.86,0.7,0xffd24d);
      const D=[['furniture_loungeSofa',1.9,[2.35,0,2.4],{ry:-Math.PI/2}],['furniture_bookcaseClosedWide',1.3,[-2.7,0,1.0],{ry:Math.PI/2}],['furniture_lampRoundFloor',1.6,[2.6,0,0.2],{}],['furniture_pottedPlant',1.1,[-2.6,0,3.6],{}],['furniture_rugRound',2.0,[0,0,1.7],{}],['furniture_cabinetTelevision',1.2,[-2.7,0,2.6],{ry:Math.PI/2}],['furniture_televisionModern',0.9,[-2.7,0.62,2.6],{ry:Math.PI/2}],['furniture_sideTable',0.55,[2.6,0,3.5],{}]];
      D.forEach(d=>kspawn(d[0],d[1],d[2],d[3]));
      const on=0.86; // table top height
      const G=[['furniture_bear',0.28,[0.75,on,0.55]],['furniture_books',0.22,[1.5,on,0.4]],['furniture_laptop',0.3,[1.15,on,0.95]],['furniture_radio',0.22,[1.5,on,0.9]],['food_apple',0.09,[0.85,on,0.9]],['food_banana',0.18,[1.0,on,0.4]],['food_burger',0.12,[1.3,on,0.6]],['food_donut_sprinkles',0.1,[0.7,on,0.75]],['food_cake',0.18,[1.4,on,0.7]],['food_cup',0.1,[0.95,on,0.62]],['food_soda_can',0.12,[1.25,on,0.45]],['food_pizza_box',0.3,[1.1,on+0.1,0.7]],
        ['food_watermelon',0.25,[-0.4,0,0.9]],['food_pumpkin',0.2,[-0.9,0,1.3]],['furniture_pillow',0.4,[-0.2,0,1.9]],['furniture_cardboardBoxClosed',0.4,[0.5,0,2.0]],['food_orange',0.08,[-0.6,0,0.6]],['food_pear',0.1,[-1.0,0,0.5]],['food_strawberry',0.07,[0.3,0,1.2]],['food_croissant',0.14,[-0.3,0,1.3]],['food_mug',0.1,[0.1,0,0.9]],['food_bottle_ketchup',0.2,[-1.2,0,1.1]],['food_lemon',0.08,[0.0,0,2.3]],['food_tomato',0.08,[-0.7,0,2.2]]];
      G.forEach((o,i)=>kspawn(o[0],o[1],o[2],{dyn:true,mass:o[1]*3,ry:i}));
      buildMirror(); buildAvatar();
    }
  }
  function size(){ const W=innerWidth,H=innerHeight; renderer.setSize(W,H,false); cam.aspect=W/H; cam.updateProjectionMatrix(); }
  size(); addEventListener('resize',size);
  const ray=new THREE.Raycaster(), v3=new THREE.Vector3();
  function pick(pt){ let best=null,bd=110;
    for(const b of items){ if(b.state==='held')continue; v3.copy(b.body.position).project(cam); if(v3.z>1)continue; const sx=(v3.x+1)/2*innerWidth, sy=(1-v3.y)/2*innerHeight; const d=Math.hypot(sx-pt[0],sy-pt[1]); if(d<bd){bd=d;best=b;} }
    return best; }
  function target(pt,dist){ ray.setFromCamera({x:pt[0]/innerWidth*2-1,y:-(pt[1]/innerHeight*2-1)},cam); return ray.ray.at(dist,new THREE.Vector3()); }
  let last=0, camYaw=0, frameN=0; const camFwd=new THREE.Vector3(0,0,-1);
  function newStroke(){ const N=900; const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(N*3),3)); geo.setDrawRange(0,0); const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:cols[strokes.length%cols.length]})); line.frustumCulled=false; scene.add(line); const s={line,n:0,N}; strokes.push(s); return s; }
  function ink(p){ if(!curStroke)curStroke=newStroke(); const s=curStroke; if(s.n>0){ const a=s.line.geometry.attributes.position.array; const i=(s.n-1)*3; if(Math.hypot(a[i]-p.x,a[i+1]-p.y,a[i+2]-p.z)<0.012)return; } if(s.n>=s.N)return; const a=s.line.geometry.attributes.position; a.setXYZ(s.n,p.x,p.y,p.z); s.n++; a.needsUpdate=true; s.line.geometry.setDrawRange(0,s.n); }
  const api={
    root,
    start(m){ mode=m||'tower'; root.style.display='block'; build(); last=performance.now(); },
    stop(){ root.style.display='none'; clear(); },
    base(){ return BASE; },
    frame(now,inputs,ci){
      cam.quaternion.copy(ci.q); cam.position.set(BASE.x+ci.p.x,BASE.y+ci.p.y,BASE.z+ci.p.z); cam.updateMatrixWorld(); camFwd.set(0,0,-1).applyQuaternion(cam.quaternion); camYaw=Math.atan2(-camFwd.x,-camFwd.z);
      const dt=Math.min(0.05,(now-last)/1000||0.016); last=now; frameN++;
      inputs.forEach((inp,i)=>{
        const h=held[i];
        if(inp&&inp.vis&&inp.pinch){
          if(!h){ const b=pick(inp.pt); if(b){ held[i]=b; b.state='held'; b.dist=cam.position.distanceTo(b.body.position); b.hist=[]; b.body.type=CANNON.Body.KINEMATIC; b.body.mass=0; b.body.updateMassProperties(); b.body.velocity.setZero(); b.body.angularVelocity.setZero(); if(b.kind==='pen')curStroke=null; } }
          else { const t=target(inp.pt,h.dist); h.body.position.set(t.x,Math.max(0.1,t.y),t.z); h.hist.push([now,t.x,t.y,t.z]); while(h.hist.length&&now-h.hist[0][0]>140)h.hist.shift(); if(h.kind==='pen'){ h.body.quaternion.setFromEuler(0.5,camYaw,0); ink(h.body.position); } }
        } else if(h){
          const hs=h.hist; let vx=0,vy=0,vz=0; if(hs.length>=2){ const a=hs[0],b=hs[hs.length-1],dtt=Math.max(0.04,(b[0]-a[0])/1000); vx=(b[1]-a[1])/dtt; vy=(b[2]-a[2])/dtt; vz=(b[3]-a[3])/dtt; }
          let sp=Math.hypot(vx,vy,vz); const k=sp>20?20/sp:1; vx*=k;vy*=k;vz*=k; sp=Math.hypot(vx,vy,vz);
          // small forward push only (a 2D camera cannot see depth): 35% of flick speed along your view
          const fwd=h.kind==='pen'?0:sp*0.35;
          h.body.type=CANNON.Body.DYNAMIC; h.body.mass=h.kind==='pen'?0.1:(h.kind==='ball'?2:1.2); h.body.updateMassProperties(); h.body.wakeUp();
          h.body.velocity.set(vx+camFwd.x*fwd,vy+camFwd.y*fwd,vz+camFwd.z*fwd); h.state='thrown'; h.t=now; held[i]=null; if(h.kind==='pen')curStroke=null;
        }
      });
      world.step(1/60,dt,3);
      for(const b of blocks){ b.mesh.position.copy(b.body.position); b.mesh.quaternion.copy(b.body.quaternion); }
      for(const b of items){ b.mesh.position.copy(b.body.position); b.mesh.quaternion.copy(b.body.quaternion);
        if(b.state==='thrown'&&now-b.t>(mode==='tower'?6000:9000)){ b.body.velocity.setZero(); b.body.angularVelocity.setZero(); b.body.position.copy(b.home); b.state='idle'; }
        if(b.body.position.y<-3||Math.abs(b.body.position.x)>12||Math.abs(b.body.position.z)>14){ b.body.velocity.setZero(); b.body.position.copy(b.home); b.state='idle'; } }
      if(mode==='tower'){
        let s=0; for(const b of blocks){ const p=b.body.position; if(Math.hypot(p.x-b.x0,p.y-b.y0,p.z-b.z0)>0.6)s++; }
        if(s!==score){ score=s; gs.textContent=s; } if(!over&&s>=Math.ceil(total*0.7)){ over=true; gmsg.textContent='🎉 أحسنت! سقط البرج'; }
      } else { updateAvatar(inputs,camYaw); if(frameN%2===0)renderMirror(); }
      renderer.render(scene,cam);
    }
  };
  ui.querySelector('#gex').onclick=()=>{ api.stop(); onExit&&onExit(); };
  ui.querySelector('#grs').onclick=()=>build();
  root.style.display='none';
  return api;
}
