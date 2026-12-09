import * as THREE from './lib/three.module.min.js';
import {buildEnvs} from './envs.js';

const $=s=>document.querySelector(s);
const cam=$('#cam'), envCv=$('#env'), skel=$('#skel'), wins=$('#wins'), dock=$('#dock'), hud=$('#hud'), msg=$('#msg'), fistEl=$('#fist');
let front=false, envName='camera';
const ENV_ORDER=['camera','clouds','room3d','space'];

// ---------- camera ----------
let camBusy=false, lastCamErr='';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function stopCam(){ if(cam.srcObject){cam.srcObject.getTracks().forEach(t=>t.stop()); cam.srcObject=null;} }
async function tryStream(c){ try{ return await navigator.mediaDevices.getUserMedia(c);}catch(e){ lastCamErr=e.name+': '+(e.message||''); return null; } }
async function startCam(){
  if(camBusy)return; camBusy=true;
  try{
    stopCam(); await sleep(250);
    const fm=front?'user':'environment', other=front?'environment':'user';
    const tries=[
      {video:{facingMode:{ideal:fm},width:{ideal:640},height:{ideal:480}},audio:false},
      {video:{facingMode:{ideal:fm}},audio:false},
      {video:true,audio:false},
      {video:{facingMode:{ideal:other}},audio:false},
    ];
    let stream=null;
    for(let round=0;round<3&&!stream;round++){
      for(const c of tries){ stream=await tryStream(c); if(stream)break; await sleep(300); }
      if(!stream) await sleep(900);
    }
    if(!stream){
      // last resort: try every camera one by one
      try{ const ds=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
        for(const d of ds){ stream=await tryStream({video:{deviceId:{exact:d.deviceId}},audio:false}); if(stream)break; } }catch(e){}
    }
    if(!stream) throw new Error(lastCamErr||'no camera');
    cam.srcObject=stream; await cam.play();
    const st=stream.getVideoTracks()[0].getSettings(); const isFront=(st.facingMode==='user')||(st.facingMode==null&&front);
    cam.style.transform=isFront?'scaleX(-1)':'none'; front=isFront;
  } finally { camBusy=false; }
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible' && landmarker){ startCam().catch(()=>{}); } else if(document.visibilityState!=='visible'){ stopCam(); } });

// ---------- 360 environments ----------
const renderer=new THREE.WebGLRenderer({canvas:envCv,antialias:false,powerPreference:'high-performance'});
renderer.setPixelRatio(1);
const threeCam=new THREE.PerspectiveCamera(75,1,0.1,200); threeCam.position.set(0,1.6,0);
const envs=buildEnvs();
function resize(){
  const W=innerWidth,H=innerHeight; renderer.setSize(W,H,false); threeCam.aspect=W/H; threeCam.updateProjectionMatrix();
}
addEventListener('resize',resize); resize();

// device orientation -> camera
const zee=new THREE.Vector3(0,0,1), euler=new THREE.Euler(), q0=new THREE.Quaternion(), q1=new THREE.Quaternion(-Math.sqrt(0.5),0,0,Math.sqrt(0.5));
const qDev=new THREE.Quaternion(), qYaw=new THREE.Quaternion();
let haveOri=false, yawOff=0, needRecenter=true, dragYaw=0, dragPitch=0;
addEventListener('deviceorientation',e=>{
  if(e.alpha==null)return; haveOri=true;
  const o=(screen.orientation?screen.orientation.angle:(window.orientation||0))*Math.PI/180;
  euler.set(THREE.MathUtils.degToRad(e.beta),THREE.MathUtils.degToRad(e.alpha),-THREE.MathUtils.degToRad(e.gamma),'YXZ');
  qDev.setFromEuler(euler); qDev.multiply(q1); qDev.multiply(q0.setFromAxisAngle(zee,-o));
  if(needRecenter){const eu=new THREE.Euler().setFromQuaternion(qDev,'YXZ'); yawOff=-eu.y; needRecenter=false;}
});
// drag to look (fallback / extra)
let lookDrag=null;
addEventListener('pointerdown',e=>{ if(envName!=='camera' && e.target===document.body||e.target===envCv||e.target===wins){lookDrag={x:e.clientX,y:e.clientY};} });
addEventListener('pointermove',e=>{ if(!lookDrag)return; dragYaw+=(e.clientX-lookDrag.x)*0.005; dragPitch=THREE.MathUtils.clamp(dragPitch+(e.clientY-lookDrag.y)*0.004,-1.2,1.2); lookDrag={x:e.clientX,y:e.clientY}; });
addEventListener('pointerup',()=>{lookDrag=null;});

function setEnv(name){
  envName=name; needRecenter=true; dragYaw=0; dragPitch=0;
  const isCam=name==='camera';
  envCv.style.display=isCam?'none':'block'; cam.style.opacity=isCam?'1':'0';
  document.querySelectorAll('#dock button[data-env]').forEach(b=>b.classList.toggle('on',b.dataset.env===name));
  hud.dataset.env=name;
}
function renderEnv(t){
  if(envName==='camera')return;
  const e=envs[envName]; if(!e)return; e.update(t/1000);
  qYaw.setFromAxisAngle(new THREE.Vector3(0,1,0),yawOff+dragYaw);
  threeCam.quaternion.copy(qYaw).multiply(qDev);
  if(!haveOri){threeCam.quaternion.setFromEuler(new THREE.Euler(-dragPitch,dragYaw,0,'YXZ'));}
  renderer.render(e.scene,threeCam);
}

// ---------- windows (visionOS style) ----------
let zTop=10, winId=0; const W=[];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const BW=340,BH=400; // base window size (content) ; total height = BH+40
function place(w){w.el.style.transform=`translate(${w.x-BW/2}px,${w.y-(BH+40)/2}px) scale(${w.s})`;}
const svg=(p,sz=30)=>`<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const IC={
 yt:svg('<rect x="3" y="5.5" width="18" height="13" rx="4"/><path d="M10.2 9.4v5.2l4.6-2.6z" fill="currentColor"/>'),
 browser:svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"/>'),
 maps:svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
 video:svg('<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor"/>'),
 draw:svg('<path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>'),
 clock:svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
 camera:svg('<path d="M4 8h3l1.6-2.2h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/>'),
 clouds:svg('<path d="M7 18h10.5a3.5 3.5 0 0 0 .4-6.97A5.5 5.5 0 0 0 7.3 9.6 4.2 4.2 0 0 0 7 18z"/>'),
 room3d:svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
 space:svg('<circle cx="12" cy="12" r="5"/><path d="M3.2 15.5C1.6 13 6.5 8.4 14 6.6M20.8 8.5c1.6 2.5-3.3 7.1-10.8 8.9" stroke-width="1.5"/><circle cx="19" cy="5" r="1" fill="currentColor"/>'),
 flip:svg('<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20v-4.5h4.5"/>'),
 home:svg('<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'),
 down:svg('<path d="M6 9l6 6 6-6"/>'), up:svg('<path d="M6 15l6-6 6 6"/>')
};
const APPS={
 yt:{t:'يوتيوب',g:'linear-gradient(160deg,#ff5a5a,#d10f1f)',url:'https://m.youtube.com/'},
 browser:{t:'متصفح',g:'linear-gradient(160deg,#4fb0ff,#2563eb)',url:'https://ar.m.wikipedia.org/'},
 maps:{t:'خرائط',g:'linear-gradient(160deg,#5fe08a,#0f9d58)',url:'https://www.openstreetmap.org/export/embed.html?bbox=57.9,22.9,58.9,23.9&layer=mapnik'},
 video:{t:'فيديو',g:'linear-gradient(160deg,#b58bff,#6a3df0)'},
 draw:{t:'رسم',g:'linear-gradient(160deg,#ffc15a,#f2711c)'},
 clock:{t:'ساعة',g:'linear-gradient(160deg,#5b6275,#1e2230)'}
};
function mkApp(kind){
  const d=document.createElement('div'); d.className='win';
  let inner='';
  if(APPS[kind].url) inner=`<iframe src="${APPS[kind].url}" allow="autoplay; fullscreen; encrypted-media"></iframe>`;
  if(kind==='video') inner=`<video loop playsinline src="https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"></video><div class="play" data-tap>▶</div>`;
  if(kind==='draw') inner=`<canvas data-draw width="320" height="330"></canvas><div class="pal">${['#ffffff','#ff5a5a','#ffd24d','#4dd2ff','#6ee27a'].map(c=>`<b data-tap data-c="${c}" style="background:${c}"></b>`).join('')}<u data-tap>مسح</u></div>`;
  if(kind==='clock') inner=`<div class="clk"><div class="big"></div><div class="dt"></div></div>`;
  d.innerHTML=`<div class="ttl">${APPS[kind].t}</div><span class="pill"></span><div class="content"><div class="card">${inner}</div></div><div class="below"><span class="xx" data-tap></span><span class="grab"></span><span class="rz"></span></div>`;
  const w={id:++winId,kind,el:d,x:innerWidth/2,y:innerHeight/2,s:0.5,ts:0.5};
  d.querySelector('.xx').onclick=()=>closeWin(w);
  if(kind==='video'){const v=d.querySelector('video'),p=d.querySelector('.play');p.onclick=()=>{if(v.paused){v.play();p.textContent='⏸';}else{v.pause();p.textContent='▶';}};}
  if(kind==='clock'){const f=()=>{const n=new Date();d.querySelector('.big').textContent=n.toLocaleTimeString('ar-OM',{hour:'2-digit',minute:'2-digit'});d.querySelector('.dt').textContent=n.toLocaleDateString('ar-OM',{weekday:'long',day:'numeric',month:'long'});};f();w.timer=setInterval(f,1000);}
  if(kind==='draw'){
    const c=d.querySelector('canvas'),g=c.getContext('2d');let col='#ffffff',last=null;g.lineWidth=5;g.lineCap='round';
    c.__pt=(x,y,start)=>{g.strokeStyle=col;if(start||!last){last=[x,y];}g.beginPath();g.moveTo(last[0],last[1]);g.lineTo(x,y);g.stroke();last=[x,y];};
    c.__end=()=>{last=null;};
    d.querySelectorAll('.pal b').forEach(b=>b.onclick=()=>{col=b.dataset.c;});
    d.querySelector('.pal u').onclick=()=>g.clearRect(0,0,c.width,c.height);
  }
  return w;
}
function openWin(kind){
  const ex=W.find(w=>w.kind===kind); if(ex){front_(ex);showHome(false);return;}
  const w=mkApp(kind), n=W.length;
  w.s=w.ts=clamp(innerHeight*0.72/(BH+40),0.35,1.1);
  w.x=innerWidth*(0.5+0.27*((n%3)-1)); w.y=innerHeight*0.42;
  W.push(w); wins.appendChild(w.el); front_(w); place(w); showHome(false);
}
function closeWin(w){const i=W.indexOf(w);if(i>=0)W.splice(i,1);if(w.timer)clearInterval(w.timer);w.el.remove();}
function front_(w){w.el.style.zIndex=++zTop;}

// ---------- Home view + dock ----------
const home=document.createElement('div');home.id='home';
home.innerHTML=`<div class="hrow">${Object.keys(APPS).map(k=>`<div class="app" data-tap data-app="${k}"><i style="background:${APPS[k].g}">${IC[k==='yt'?'yt':k]}</i><span>${APPS[k].t}</span></div>`).join('')}</div>
<div class="hsep">العوالم</div>
<div class="hrow">${[['camera','غرفتي','linear-gradient(160deg,#8892a6,#3b4256)'],['clouds','غيوم','linear-gradient(160deg,#8fd0ff,#3f86e8)'],['room3d','غرفة','linear-gradient(160deg,#e6b98a,#9b6a3c)'],['space','فضاء','linear-gradient(160deg,#7a4fd6,#101030)']].map(e=>`<div class="app" data-tap data-env="${e[0]}"><i style="background:${e[2]}">${IC[e[0]]}</i><span>${e[1]}</span></div>`).join('')}<div class="app" data-tap data-flip><i style="background:linear-gradient(160deg,#6b7385,#2a2f3d)">${IC.flip}</i><span>الكاميرا</span></div></div>`;
document.body.appendChild(home);
home.querySelectorAll('[data-app]').forEach(e=>e.onclick=()=>openWin(e.dataset.app));
home.querySelectorAll('[data-env]').forEach(e=>e.onclick=()=>{setEnv(e.dataset.env);showHome(false);});
home.querySelector('[data-flip]').onclick=()=>{front=!front;startCam().catch(()=>{});showHome(false);};
function showHome(on){home.classList.toggle('show',on);const b=document.getElementById('dhome');if(b)b.classList.toggle('on',on);}
const tray=document.createElement('div');tray.id='tray';dock.appendChild(tray);
function dbtn(id,icon,fn){const b=document.createElement('button');b.id=id;b.dataset.tap='';b.innerHTML=icon;b.onclick=fn;tray.appendChild(b);return b;}
dbtn('dhome',IC.home,()=>showHome(!home.classList.contains('show')));
dbtn('dworld',IC.clouds,()=>setEnv(ENV_ORDER[(ENV_ORDER.indexOf(envName)+1)%ENV_ORDER.length]));
let twoHands=false;
const hb=dbtn('dhands','<b style="font-size:15px">١</b>',()=>{twoHands=!twoHands;hb.innerHTML='<b style="font-size:15px">'+(twoHands?'٢':'١')+'</b>';if(worker)worker.postMessage({type:'hands',n:twoHands?2:1});});
const tg=dbtn('dtoggle',IC.down,()=>setDock(dock.classList.contains('closed')));
function setDock(open){dock.classList.toggle('closed',!open);tg.innerHTML=open?IC.down:IC.up;}
setDock(true);

// ---------- hand logic (worker tracking, smoothed pointer) ----------
function mapPt(n){
  const vw=cam.videoWidth||640,vh=cam.videoHeight||480,Wd=innerWidth,Hd=innerHeight;
  const sc=Math.max(Wd/vw,Hd/vh),dw=vw*sc,dh=vh*sc;
  let x=n[0]*dw-(dw-Wd)/2, y=n[1]*dh-(dh-Hd)/2; if(front)x=Wd-x; return [x,y];
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function mkEl(cls){const d=document.createElement('div');d.className=cls;document.body.appendChild(d);return d;}
const slots=[0,1].map(i=>({i,seen:0,tgt:[0,0],pt:[0,0],preTip:null,anchor:[0,0],base0:[0,0],pinch:false,pc:0,rc:0,size:100,sizeS:100,grab:null,web:null,draw:null,fistT:0,
  ring:mkEl('ring'),tA:mkEl('tipg'),tB:mkEl('tipg'),vis:false,hasData:false,lastFresh:0}));
let fistCooldown=0, hovEl=[null,null];
function setVis(s,v){ if(s.vis===v)return; s.vis=v; const d=v?'block':'none'; s.ring.style.display=d; s.tA.style.display=d; s.tB.style.display=d; }
function assign(dets,now){
  slots.forEach(s=>s.det=null);
  for(const d of dets){
    let best=null,bd=1e9;
    for(const s of slots){ if(s.det)continue; const dd=(now-s.seen<500)?dist(s.pt,d.tip):(1e8+s.i); if(dd<bd){bd=dd;best=s;} }
    if(best)best.det=d;
  }
}
const winOf=el=>{const w=el&&el.closest?el.closest('.win'):null;return w?W.find(x=>x.el===w):null;};
// generous hit test: exact element first, then a ring of samples around the pointer
function probe(pt){
  const offs=[[0,0],[16,0],[-16,0],[0,16],[0,-16],[28,0],[-28,0],[0,28],[0,-28],[20,20],[-20,20],[20,-20],[-20,-20]];
  let first=document.elementFromPoint(pt[0],pt[1]);
  const tap0=first&&first.closest?first.closest('[data-tap]'):null; if(tap0)return {el:first,tap:tap0};
  for(let k=1;k<offs.length;k++){const e=document.elementFromPoint(pt[0]+offs[k][0],pt[1]+offs[k][1]);const t=e&&e.closest?e.closest('[data-tap]'):null;if(t)return {el:e,tap:t};}
  return {el:first,tap:null};
}
function winNear(pt){ // a window whose box (grown by 26px) contains the point; top-most first
  const list=[...W].sort((a,b)=>(+b.el.style.zIndex)-(+a.el.style.zIndex));
  for(const w of list){const r=w.el.getBoundingClientRect(); if(pt[0]>r.left-26&&pt[0]<r.right+26&&pt[1]>r.top-26&&pt[1]<r.bottom+26)return w;}
  return null;
}
function endSlot(s){
  if(s.web){ const g=s.web; if(!g.moved){ const r=g.iframe.getBoundingClientRect(); const k=r.width/g.iframe.offsetWidth||1;
      try{g.iframe.contentWindow.postMessage({wa:'click',x:(g.x0-r.left)/k,y:(g.y0-r.top)/k},'*');}catch(e){} } s.web=null; }
  if(s.draw){ s.draw.__end&&s.draw.__end(); s.draw=null; }
  s.grab=null;
}
function feed(dets,now){ // new tracking data: update targets and pinch state machine
  assign(dets,now);
  for(const s of slots){
    const d=s.det;
    if(!d)continue;
    s.seen=now; s.size=d.size; s.fist=d.fist; s.tip=d.tip; s.thumb=d.thumb;
    if(!s.pinch){
      s.tgt=d.tip; if(d.ratio>0.75||!s.preTip)s.preTip=d.tip;
      s.pc = d.ratio<0.45 ? s.pc+1 : 0;
      if(s.pc>=2){ s.pinch=true; s.rc=0; s.anchor=s.preTip||d.tip; s.base0=d.base; s.pt=s.anchor.slice(); s.tgt=s.anchor.slice(); s.started=true; }
    } else {
      s.tgt=[s.anchor[0]+(d.base[0]-s.base0[0]), s.anchor[1]+(d.base[1]-s.base0[1])];
      s.rc = d.ratio>0.72 ? s.rc+1 : 0;
      if(s.rc>=2){ s.pinch=false; s.pc=0; s.released=true; }
    }
  }
}
function step(now){ // every display frame
  const grabsByWin=new Map();
  for(const s of slots){
    const alive=now-s.seen<250;
    if(!alive){
      if(s.pinch && now-s.seen>450){ endSlot(s); s.pinch=false; }
      if(!s.pinch){ setVis(s,false); s.fistT=0; continue; }
    }
    if(!s.hasData){ s.pt=s.tgt.slice(); s.hasData=true; }
    // smoothing with dead-zone
    const dx=s.tgt[0]-s.pt[0], dy=s.tgt[1]-s.pt[1], dd=Math.hypot(dx,dy);
    if(dd>2){ const a=Math.min(0.8,0.18+dd/140); s.pt[0]+=dx*a; s.pt[1]+=dy*a; }
    s.sizeS+= (s.size-s.sizeS)*0.2;
    setVis(s,true);
    s.ring.style.transform=`translate(${s.pt[0]}px,${s.pt[1]}px)`;
    s.ring.classList.toggle('pinch',s.pinch);
    if(s.tip&&s.thumb&&!s.pinch){ s.tA.style.transform=`translate(${s.tip[0]}px,${s.tip[1]}px)`; s.tB.style.transform=`translate(${s.thumb[0]}px,${s.thumb[1]}px)`; s.tA.style.opacity=s.tB.style.opacity=.7; }
    else { s.tA.style.opacity=s.tB.style.opacity=0; }
    if(!s.pinch){
      if((now|0)%3===0||true){ const p=probe(s.pt); const h=p.tap;
        if(h!==hovEl[s.i]){ if(hovEl[s.i])hovEl[s.i].classList.remove('hov'); if(h)h.classList.add('hov'); hovEl[s.i]=h; }
        const w=winOf(p.el)||winNear(s.pt); W.forEach(x=>x.el.classList.toggle('hot',x===w)); s.ring.classList.toggle('big',!!h); }
    }
    if(s.started){ s.started=false;
      const p=probe(s.pt), tap=p.tap, el=p.el;
      const dr=el&&el.closest&&el.closest('[data-draw]');
      let w=winOf(el);
      if(tap){ tap.click(); s.tapped=true; }
      else if(dr){ const r=dr.getBoundingClientRect(),k=r.width/dr.width; s.draw=dr; dr.__pt((s.pt[0]-r.left)/k,(s.pt[1]-r.top)/k,true); if(w)front_(w); }
      else {
        if(!w) w=winNear(s.pt);
        if(w){
          front_(w);
          const other=slots.find(o=>o!==s&&o.pinch);
          const isRz=el&&el.closest&&el.closest('.rz');
          if(isRz){ s.grab={win:w,mode:'rz',d0:Math.max(dist(s.pt,[w.x,w.y]),20),s0:w.s}; }
          else if(el&&el.tagName==='IFRAME'){
            if(other&&other.web&&other.web.win===w){ other.grab={win:w,ox:0,oy:0,size0:other.sizeS,s0:w.s}; other.web=null; s.grab={win:w,ox:0,oy:0,size0:s.sizeS,s0:w.s}; }
            else s.web={win:w,iframe:el,x0:s.pt[0],y0:s.pt[1],ly:s.pt[1],moved:false};
          }
          else s.grab={win:w,ox:w.x-s.pt[0],oy:w.y-s.pt[1],size0:s.sizeS,s0:w.s};
        }
      }
    }
    if(s.released){ s.released=false; endSlot(s); }
    if(s.pinch&&s.draw){ const dr=s.draw,r=dr.getBoundingClientRect(),k=r.width/dr.width; dr.__pt((s.pt[0]-r.left)/k,(s.pt[1]-r.top)/k,false); }
    if(s.pinch&&s.web){ const g=s.web; if(!g.moved&&dist([g.x0,g.y0],s.pt)>22)g.moved=true;
      if(g.moved){ const r=g.iframe.getBoundingClientRect(),k=r.width/g.iframe.offsetWidth||1; const dy=(g.ly-s.pt[1])/k; g.ly=s.pt[1];
        try{g.iframe.contentWindow.postMessage({wa:'scroll',dy:dy*1.6},'*');}catch(e){} } }
    if(s.pinch&&s.grab){ if(!grabsByWin.has(s.grab.win))grabsByWin.set(s.grab.win,[]); grabsByWin.get(s.grab.win).push(s); }
    if(s.fist&&!s.pinch&&alive){ s.fistT+= (s.lastT?now-s.lastT:0); } else s.fistT=0;
    s.lastT=now;
  }
  for(const [win,ss] of grabsByWin){
    if(ss.length>=2){
      const a=ss[0],b=ss[1]; const d=dist(a.pt,b.pt);
      if(!win.d0){win.d0=d;win.sd0=win.s;win.cx0=(a.pt[0]+b.pt[0])/2-win.x;win.cy0=(a.pt[1]+b.pt[1])/2-win.y;}
      win.ts=clamp(win.sd0*d/win.d0,0.2,2.6);
      win.x=(a.pt[0]+b.pt[0])/2-win.cx0; win.y=(a.pt[1]+b.pt[1])/2-win.cy0;
    } else {
      const s=ss[0],g=s.grab; win.d0=null;
      if(g.mode==='rz'){ win.ts=clamp(g.s0*dist(s.pt,[win.x,win.y])/g.d0,0.2,2.6); }
      else {
        win.x=s.pt[0]+g.ox; win.y=s.pt[1]+g.oy;
        const ratio=front? s.sizeS/g.size0 : g.size0/s.sizeS;
        win.ts=clamp(g.s0*Math.pow(ratio,1.0),0.2,2.6);
      }
    }
  }
  for(const w of W){ if(!grabsByWin.has(w))w.d0=null; const ds=w.ts-w.s; if(Math.abs(ds)>0.001)w.s+=ds*0.35; place(w); }
  const ft=Math.max(...slots.map(s=>s.fistT));
  if(now<fistCooldown){fistEl.style.display='none';}
  else if(ft>250){fistEl.style.display='block';fistEl.textContent='✊ '+Math.min(100,Math.round(ft/12))+'%';
    if(ft>1200){fistCooldown=now+2000;slots.forEach(s=>s.fistT=0);fistEl.style.display='none';
      setEnv(ENV_ORDER[(ENV_ORDER.indexOf(envName)+1)%ENV_ORDER.length]);}}
  else fistEl.style.display='none';
}
function analyse(lm){
  const p=lm.map(mapPt);
  const size=Math.max(dist(p[0],p[9]),20);
  const ratio=dist(p[4],p[8])/size;
  let fist=true; for(const [t,pip] of [[8,6],[12,10],[16,14],[20,18]]){ if(!(dist(p[t],p[0])<dist(p[pip],p[0])*1.05)) fist=false; }
  return {size,ratio,tip:p[8],thumb:p[4],base:p[5],fist};
}

// ---------- main ----------
let worker=null, ready=false, busy=false, frames=0, fps=0, fpsT=performance.now(), lastMs=0, fresh=null;
function startWorker(){
  return new Promise((res,rej)=>{
    worker=new Worker('tracker.js');
    worker.onerror=e=>rej(new Error('worker: '+(e.message||'failed')));
    worker.onmessage=e=>{
      const m=e.data;
      if(m.type==='ready'){ready=true;res();}
      else if(m.type==='error'){ if(!ready)rej(new Error(m.msg)); else console.log(m.msg); }
      else if(m.type==='res'){ lastMs=m.ms; fresh=m; busy=false; frames++; pump(); }
    };
    worker.postMessage({type:'init',base:location.origin,hands:1});
  });
}
function pump(){
  if(busy||!ready||cam.readyState<2||!cam.videoWidth)return;
  busy=true;
  const w=256,h=Math.round(256*cam.videoHeight/cam.videoWidth);
  createImageBitmap(cam,{resizeWidth:w,resizeHeight:h,resizeQuality:'low'}).then(b=>worker.postMessage({type:'frame',bmp:b,t:performance.now()},[b])).catch(()=>{busy=false;setTimeout(pump,50);});
}
async function init(){
  if(/nocam/.test(location.hash)){msg.style.display='none';showHome(true);setEnv((location.hash.match(/env=(\w+)/)||[0,'camera'])[1]);if(/open/.test(location.hash)){openWin('draw');openWin('browser');}
    if(/track/.test(location.hash)){await startCam().catch(()=>{});await startWorker();pump();} requestAnimationFrame(loop);return;}
  try{
    await startCam();
  }catch(e){ msg.innerHTML='لم أستطع تشغيل الكاميرا.<br>أغلق أي تطبيق يستخدم الكاميرا (مثل كاميرا الجوال أو لومي) ثم اضغط إعادة المحاولة.<br><small>'+(lastCamErr||e.message)+'</small><br><br><button id="retry" data-tap style="font-size:22px;padding:12px 28px;border-radius:30px;border:0;background:#35e0ff">إعادة المحاولة</button>'; document.getElementById('retry').onclick=()=>{msg.textContent='…';init();}; return; }
  msg.textContent='جاري تحميل تتبّع اليد…';
  try{ await startWorker(); }catch(e){ msg.innerHTML='تعذّر تحميل تتبّع اليد: '+e.message; return; }
  msg.innerHTML='جاهز ✋<br><small>اقرص بالإبهام والسبابة كأنك تضغط زر • اقرص واسحب للتحريك</small>';
  setTimeout(()=>msg.style.display='none',3000);
  showHome(true);
  setEnv((location.hash.match(/env=(\w+)/)||[0,'camera'])[1]);
  pump(); requestAnimationFrame(loop);
}
function loop(t){
  requestAnimationFrame(loop);
  if(fresh){ const m=fresh; fresh=null; feed(m.hands.map(analyse),t); }
  step(t);
  if(t-fpsT>1000){ hud.textContent=`${frames}fps • ${Math.round(lastMs)}ms`; frames=0; fpsT=t; }
  renderEnv(t);
  if(ready&&!busy)pump();
}
init();
