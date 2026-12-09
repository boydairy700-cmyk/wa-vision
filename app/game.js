// "برج الكتل": hand-controlled physics throwing game (pinch a ball, move, release to throw)
import * as THREE from './lib/three.module.min.js';
import * as CANNON from './lib/cannon-es.js';
export function createGame(root, onExit){
  const canvas=document.createElement('canvas'); canvas.className='gcv'; root.appendChild(canvas);
  const ui=document.createElement('div'); ui.className='gui'; ui.innerHTML=`<div class="gscore"><b>🧱</b> <span id="gs">0</span>/<span id="gt">0</span></div><div class="gmsg" id="gm"></div><div class="gbtns"><span data-tap id="grs">إعادة</span><span data-tap id="gex">خروج</span></div>`;
  root.appendChild(ui);
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'}); renderer.setPixelRatio(1); renderer.setClearColor(0,0);
  const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(60,1,0.1,60); cam.position.set(0,1.5,4.2); cam.lookAt(0,0.9,-3);
  scene.add(new THREE.HemisphereLight(0xffffff,0x556070,1.6)); const dl=new THREE.DirectionalLight(0xffffff,2); dl.position.set(2,5,3); scene.add(dl);
  const world=new CANNON.World({gravity:new CANNON.Vec3(0,-9.8,0)}); world.allowSleep=true; world.solver.iterations=8;
  const mat=new CANNON.Material('m'); world.addContactMaterial(new CANNON.ContactMaterial(mat,mat,{friction:0.5,restitution:0.15}));
  const ground=new CANNON.Body({mass:0,shape:new CANNON.Plane(),material:mat}); ground.quaternion.setFromEuler(-Math.PI/2,0,0); world.addBody(ground);
  const gm=new THREE.Mesh(new THREE.CircleGeometry(7,32),new THREE.MeshStandardMaterial({color:0x3b6e4f,roughness:1,transparent:true,opacity:0.55})); gm.rotation.x=-Math.PI/2; scene.add(gm);
  let blocks=[], balls=[], held=[null,null], score=0, total=0, over=false, thrown=0;
  const gs=ui.querySelector('#gs'), gt=ui.querySelector('#gt'), gmsg=ui.querySelector('#gm');
  const BW=0.5,BH=0.32,BD=0.5, cols=['#ff9a3c','#ff6b6b','#ffd24d','#4dd2ff','#7be07b','#b58bff'];
  function clear(){ [...blocks,...balls].forEach(o=>{scene.remove(o.mesh);world.removeBody(o.body);}); blocks=[];balls=[];held=[null,null]; }
  function addBlock(x,y,z,i){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(BW,BH,BD),new THREE.MeshStandardMaterial({color:cols[i%cols.length],roughness:.45})); scene.add(mesh);
    const body=new CANNON.Body({mass:1,shape:new CANNON.Box(new CANNON.Vec3(BW/2,BH/2,BD/2)),material:mat,position:new CANNON.Vec3(x,y,z),sleepSpeedLimit:0.3,sleepTimeLimit:0.5,allowSleep:true,linearDamping:.05,angularDamping:.05}); body.sleep(); world.addBody(body);
    blocks.push({mesh,body,x0:x,y0:y,z0:z,out:false});
  }
  function addBall(i){
    const r=0.2; const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,16,12),new THREE.MeshStandardMaterial({color:[0xff5a5a,0xffd24d,0x4dd2ff,0x7be07b,0xb58bff][i%5],roughness:.3,metalness:.1})); scene.add(mesh);
    const body=new CANNON.Body({mass:2.5,shape:new CANNON.Sphere(r),material:mat,position:new CANNON.Vec3(-1.0+i*0.5,0.95+(i%2)*0.08,2.4),linearDamping:.02}); world.addBody(body);
    balls.push({mesh,body,r,home:body.position.clone(),state:'idle',t:0,hist:[]});
  }
  function build(){
    clear(); score=0; over=false; thrown=0; gmsg.textContent='اقرص كرة، حرّك يدك، وأفلت لترمي نحو البرج';
    for(let row=0;row<7;row++) for(let c=0;c<4;c++) addBlock(-0.75+c*BW+(row%2?BW/2-0.25:-0.25)+0.25*0,BH/2+row*BH+0.001,-3.2,row*4+c);
    for(let i=0;i<5;i++) addBall(i);
    total=blocks.length; gt.textContent=total; gs.textContent=0;
  }
  function size(){ const W=innerWidth,H=innerHeight; renderer.setSize(W,H,false); cam.aspect=W/H; cam.updateProjectionMatrix(); }
  size(); addEventListener('resize',size);
  const YA=new THREE.Vector3(0,1,0); const ray=new THREE.Raycaster(), v3=new THREE.Vector3();
  function pick(pt){ // nearest ball to the pointer on screen (with slop)
    let best=null,bd=95;
    for(const b of balls){ if(b.state==='held')continue; v3.copy(b.body.position).project(cam); const sx=(v3.x+1)/2*innerWidth, sy=(1-v3.y)/2*innerHeight; const d=Math.hypot(sx-pt[0],sy-pt[1]); if(d<bd){bd=d;best=b;} }
    return best;
  }
  function target(pt,dist){ ray.setFromCamera({x:pt[0]/innerWidth*2-1,y:-(pt[1]/innerHeight*2-1)},cam); return ray.ray.at(dist,new THREE.Vector3()); }
  let last=0; const camFwd=new THREE.Vector3(0,0,-1); let camYaw=0; const _o=new THREE.Vector3();
  const api={
    root,
    start(){ root.style.display='block'; build(); last=performance.now(); },
    stop(){ root.style.display='none'; clear(); },
    frame(now,inputs,ci){
      if(ci){ cam.quaternion.copy(ci.q); cam.position.set(ci.p.x,1.5+ci.p.y,4.2+ci.p.z); cam.updateMatrixWorld(); camFwd.set(0,0,-1).applyQuaternion(cam.quaternion); camYaw=Math.atan2(-camFwd.x,-camFwd.z); } // inputs[i]={pt:[x,y],pinch:bool,vis:bool}
      const dt=Math.min(0.05,(now-last)/1000||0.016); last=now;
      inputs.forEach((inp,i)=>{
        const h=held[i];
        if(inp&&inp.vis&&inp.pinch){
          if(!h){ const b=pick(inp.pt); if(b){ held[i]=b; b.state='held'; b.dist=cam.position.distanceTo(b.body.position); b.hist=[]; b.body.type=CANNON.Body.KINEMATIC; b.body.mass=0; b.body.updateMassProperties(); b.body.velocity.setZero(); } }
          else { const t=target(inp.pt,h.dist); h.body.position.set(t.x,Math.max(h.r,t.y),t.z); h.hist.push([now,t.x,t.y,t.z]); while(h.hist.length&&now-h.hist[0][0]>160)h.hist.shift(); }
        } else if(h){
          const hs=h.hist; let vx=0,vy=0,vz=0; if(hs.length>=2){ const a=hs[0],b=hs[hs.length-1],dtt=Math.max(0.03,(b[0]-a[0])/1000); vx=(b[1]-a[1])/dtt; vy=(b[2]-a[2])/dtt; vz=(b[3]-a[3])/dtt; }
          let sp=Math.hypot(vx,vy,vz); const k=sp>22?22/sp:1; vx*=k;vy*=k;vz*=k; sp=Math.hypot(vx,vy,vz);
          // aim assist: a flick always goes toward the tower
          const fwd=Math.max(7,sp*1.1);
          h.body.type=CANNON.Body.DYNAMIC; h.body.mass=2.5; h.body.updateMassProperties(); h.body.wakeUp();
          h.body.velocity.set(vx*0.8+camFwd.x*fwd,Math.max(vy*0.8,1.5)+camFwd.y*fwd,vz*0.3+camFwd.z*fwd); h.state='thrown'; h.t=now; held[i]=null; thrown++;
        }
      });
      // idle balls float at arm's reach in front of you and follow you
      balls.forEach((b,i)=>{ if(b.state==='idle'){ _o.set(-1.0+i*0.5,-0.62+(i%2)*0.07,-1.8).applyAxisAngle(YA,camYaw); b.body.position.set(cam.position.x+_o.x,cam.position.y+_o.y,cam.position.z+_o.z); b.body.velocity.setZero(); b.body.angularVelocity.setZero(); } });
      world.step(1/60,dt,3);
      for(const b of blocks){ b.mesh.position.copy(b.body.position); b.mesh.quaternion.copy(b.body.quaternion); }
      for(const b of balls){ b.mesh.position.copy(b.body.position); b.mesh.quaternion.copy(b.body.quaternion);
        if(b.state==='thrown'&&now-b.t>3500){ b.body.velocity.setZero(); b.body.angularVelocity.setZero(); b.state='idle'; } }
      let s=0; for(const b of blocks){ const p=b.body.position; if(Math.hypot(p.x-b.x0,p.y-b.y0,p.z-b.z0)>0.6)s++; }
      if(s!==score){ score=s; gs.textContent=s; }
      if(!over&&s>=Math.ceil(total*0.7)){ over=true; gmsg.textContent='🎉 أحسنت! سقط البرج'; }
      renderer.render(scene,cam);
    }
  };
  ui.querySelector('#gex').onclick=()=>{ api.stop(); onExit&&onExit(); };
  ui.querySelector('#grs').onclick=()=>build();
  root.style.display='none';
  return api;
}
