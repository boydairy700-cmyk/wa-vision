import * as THREE from './lib/three.module.min.js';

function rnd(a,b){return a+Math.random()*(b-a);}
function cv(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}

let _ct=null;
function cloudsTexture(){
  if(_ct)return _ct;
  const W=2048,H=1024,c=cv(1024,512),g=c.getContext('2d');g.scale(0.5,0.5);
  let gr=g.createLinearGradient(0,0,0,H*0.5);
  gr.addColorStop(0,'#1f4fa8');gr.addColorStop(0.6,'#5fa2e8');gr.addColorStop(1,'#cfe6fb');
  g.fillStyle=gr;g.fillRect(0,0,W,H*0.5);
  gr=g.createLinearGradient(0,H*0.5,0,H);
  gr.addColorStop(0,'#ffe9d0');gr.addColorStop(0.4,'#f4f8ff');gr.addColorStop(1,'#9fc4ea');
  g.fillStyle=gr;g.fillRect(0,H*0.5,W,H*0.5);
  const sun=g.createRadialGradient(W*0.3,H*0.46,5,W*0.3,H*0.46,260);
  sun.addColorStop(0,'rgba(255,250,220,1)');sun.addColorStop(0.2,'rgba(255,230,170,.7)');sun.addColorStop(1,'rgba(255,220,160,0)');
  g.fillStyle=sun;g.fillRect(0,0,W,H);
  function puff(x,y,r,a){
    for(const dx of [-W,0,W]){
      const q=g.createRadialGradient(x+dx,y,0,x+dx,y,r);
      q.addColorStop(0,`rgba(255,255,255,${a})`);q.addColorStop(0.6,`rgba(255,255,255,${a*0.5})`);q.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=q;g.fillRect(x+dx-r,y-r,r*2,r*2);
    }
  }
  for(let i=0;i<150;i++){const y=rnd(H*0.18,H*0.5);puff(rnd(0,W),y,rnd(40,130)*(0.5+y/H),rnd(0.25,0.6));}
  for(let i=0;i<380;i++){const y=rnd(H*0.46,H*0.95);puff(rnd(0,W),y,rnd(60,200),rnd(0.35,0.8));}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;_ct=t;return t;
}
function nebulaTexture(){
  const W=2048,H=1024,c=cv(1024,512),g=c.getContext('2d');g.scale(0.5,0.5);
  g.fillStyle='#02030a';g.fillRect(0,0,W,H);
  const cols=['rgba(120,60,200,','rgba(40,120,220,','rgba(220,60,140,','rgba(30,200,180,'];
  for(let i=0;i<40;i++){
    const x=rnd(0,W),y=rnd(0,H),r=rnd(150,420),col=cols[i%4];
    for(const dx of [-W,0,W]){const q=g.createRadialGradient(x+dx,y,0,x+dx,y,r);
      q.addColorStop(0,col+'0.28)');q.addColorStop(1,col+'0)');g.fillStyle=q;g.fillRect(x+dx-r,y-r,2*r,2*r);}
  }
  for(let i=0;i<2500;i++){const a=rnd(0.4,1);g.fillStyle=`rgba(255,255,255,${a})`;const s=Math.random()<0.05?2.2:1.1;g.fillRect(rnd(0,W),rnd(0,H),s,s);}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;return t;
}
function planetTexture(){
  const c=cv(512,256),g=c.getContext('2d');
  for(let y=0;y<256;y++){const v=Math.sin(y*0.09)*20+Math.sin(y*0.31)*10;g.fillStyle=`rgb(${190+v},${140+v},${90+v/2})`;g.fillRect(0,y,512,1);}
  for(let i=0;i<40;i++){g.fillStyle=`rgba(255,255,255,${rnd(0.03,0.1)})`;g.fillRect(rnd(0,512),rnd(0,256),rnd(30,120),rnd(2,8));}
  return new THREE.CanvasTexture(c);
}
function woodTexture(){
  const c=cv(512,512),g=c.getContext('2d');
  for(let i=0;i<8;i++){g.fillStyle=`hsl(28,${40+rnd(0,10)}%,${38+rnd(0,10)}%)`;g.fillRect(0,i*64,512,64);g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,i*64,512,2);}
  for(let i=0;i<300;i++){g.fillStyle='rgba(60,30,10,.12)';g.fillRect(rnd(0,512),rnd(0,512),rnd(20,120),1);}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,4);t.colorSpace=THREE.SRGBColorSpace;return t;
}

export function buildEnvs(){
  const envs={};
  envs.mk_clouds=()=>{ const s=new THREE.Scene();
    const m=new THREE.Mesh(new THREE.SphereGeometry(50,32,20),new THREE.MeshBasicMaterial({map:cloudsTexture(),side:THREE.BackSide}));
    s.add(m); envs.clouds={scene:s,update(t){m.rotation.y=t*0.002;}}; };
  envs.mk_space=()=>{ const s=new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(80,32,20),new THREE.MeshBasicMaterial({map:nebulaTexture(),side:THREE.BackSide})));
    const p=new THREE.Mesh(new THREE.SphereGeometry(7,48,32),new THREE.MeshLambertMaterial({map:planetTexture()}));
    p.position.set(-14,4,-30);s.add(p);
    const ring=new THREE.Mesh(new THREE.RingGeometry(10,15,64),new THREE.MeshBasicMaterial({color:0xd8b88a,side:THREE.DoubleSide,transparent:true,opacity:0.55}));
    ring.position.copy(p.position);ring.rotation.x=1.2;ring.rotation.y=0.3;s.add(ring);
    const moon=new THREE.Mesh(new THREE.SphereGeometry(1.6,32,24),new THREE.MeshLambertMaterial({color:0xbbbbc8}));moon.position.set(18,-3,-24);s.add(moon);
    s.add(new THREE.AmbientLight(0x404060,1.2));const L=new THREE.DirectionalLight(0xffffff,2.4);L.position.set(20,10,10);s.add(L);
    envs.space={scene:s,update(t){p.rotation.y=t*0.05;ring.rotation.z=t*0.01;moon.position.x=18*Math.cos(t*0.05);moon.position.z=-24+6*Math.sin(t*0.05);}}; };
  envs.mk_room3d=()=>{ const s=new THREE.Scene();s.background=new THREE.Color(0xe8e2d8);
    const wall=new THREE.MeshLambertMaterial({color:0xefe7da});
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(8,8),new THREE.MeshLambertMaterial({map:woodTexture()}));floor.rotation.x=-Math.PI/2;s.add(floor);
    const ceil=new THREE.Mesh(new THREE.PlaneGeometry(8,8),new THREE.MeshLambertMaterial({color:0xffffff}));ceil.rotation.x=Math.PI/2;ceil.position.y=3;s.add(ceil);
    function wallAt(x,z,ry,w=8){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,3),wall);m.position.set(x,1.5,z);m.rotation.y=ry;s.add(m);return m;}
    wallAt(0,4,Math.PI);wallAt(4,0,-Math.PI/2);wallAt(-4,0,Math.PI/2);
    // front wall with a window
    wallAt(-2.6,-4,0,2.8);wallAt(2.6,-4,0,2.8);
    const top=new THREE.Mesh(new THREE.PlaneGeometry(2.4,0.8),wall);top.position.set(0,2.6,-4);s.add(top);
    const bot=new THREE.Mesh(new THREE.PlaneGeometry(2.4,0.9),wall);bot.position.set(0,0.45,-4);s.add(bot);
    const sky=new THREE.Mesh(new THREE.PlaneGeometry(2.4,1.3),new THREE.MeshBasicMaterial({map:cloudsTexture()}));sky.position.set(0,1.35,-4.05);s.add(sky);
    const frameM=new THREE.MeshLambertMaterial({color:0xffffff});
    for(const [x,y,w,h] of [[0,2.0,2.5,0.06],[0,0.7,2.5,0.06],[-1.2,1.35,0.06,1.4],[1.2,1.35,0.06,1.4],[0,1.35,0.04,1.3]]){const f=new THREE.Mesh(new THREE.BoxGeometry(w,h,0.08),frameM);f.position.set(x,y,-3.97);s.add(f);}
    function box(w,h,d,x,y,z,col){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshLambertMaterial({color:col}));m.position.set(x,y,z);s.add(m);return m;}
    // rug
    const rug=new THREE.Mesh(new THREE.CircleGeometry(1.6,40),new THREE.MeshLambertMaterial({color:0x3f6e8c}));rug.rotation.x=-Math.PI/2;rug.position.set(0,0.01,-1.2);s.add(rug);
    // sofa on the right
    box(2.4,0.45,1,2.6,0.25,-0.6,0x35506b);box(2.4,0.7,0.25,2.6,0.75,-1.05,0x2d4560);box(0.25,0.6,1,3.75,0.5,-0.6,0x2d4560);box(0.25,0.6,1,1.45,0.5,-0.6,0x2d4560);
    // table
    box(1.1,0.06,0.7,0,0.45,-1.2,0x8a5a36);for(const [x,z] of [[-.5,-.3],[.5,-.3],[-.5,.3],[.5,.3]])box(0.06,0.45,0.06,x,0.22,-1.2+z,0x5a3a20);
    box(0.3,0.2,0.2,0.1,0.58,-1.2,0xe8b44c);
    // shelf and plant on left
    box(0.4,2.2,1.6,-3.7,1.1,-1.5,0x6b4a2f);for(let i=0;i<4;i++)box(0.42,0.04,1.55,-3.69,0.4+i*0.55,-1.5,0x8a5a36);
    for(let i=0;i<10;i++)box(0.12,0.3,0.2,-3.65,0.6+Math.floor(i/3)*0.55,-2.0+(i%3)*0.4,[0xc0504d,0x4f81bd,0x9bbb59,0xf79646][i%4]);
    const pot=new THREE.Mesh(new THREE.CylinderGeometry(0.25,0.18,0.4,16),new THREE.MeshLambertMaterial({color:0xb5651d}));pot.position.set(-2.8,0.2,1.8);s.add(pot);
    for(let i=0;i<9;i++){const l=new THREE.Mesh(new THREE.SphereGeometry(0.22,10,8),new THREE.MeshLambertMaterial({color:0x2e8b57}));l.position.set(-2.8+rnd(-0.25,0.25),0.7+rnd(0,0.6),1.8+rnd(-0.25,0.25));s.add(l);}
    // pictures
    box(1.2,0.8,0.04,3.95,1.8,0.8,0xffffff).rotation.y=-Math.PI/2;box(1.1,0.7,0.05,3.93,1.8,0.8,0xe07a5f).rotation.y=-Math.PI/2;
    // lamp
    box(0.05,1.5,0.05,1.2,0.75,1.5,0x333333);const sh=new THREE.Mesh(new THREE.ConeGeometry(0.3,0.35,20,1,true),new THREE.MeshBasicMaterial({color:0xffe6a8,side:THREE.DoubleSide}));sh.position.set(1.2,1.6,1.5);s.add(sh);
    s.add(new THREE.AmbientLight(0xffffff,1.0));
    const hemi=new THREE.HemisphereLight(0xcfe6ff,0x8a6a4a,1.4);s.add(hemi);
        const sun=new THREE.DirectionalLight(0xfff2d6,1.4);sun.position.set(0,3,-6);s.add(sun);
    envs.room3d={scene:s,update(){}}; };
  return envs;
}
