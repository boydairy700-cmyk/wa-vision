import * as THREE from './lib/three.module.min.js';
import {HandLandmarker, FilesetResolver} from './lib/vision_bundle.mjs';
import {buildEnvs} from './envs.js';

const $=s=>document.querySelector(s);
const cam=$('#cam'), envCv=$('#env'), skel=$('#skel'), wins=$('#wins'), dock=$('#dock'), hud=$('#hud'), msg=$('#msg'), fistEl=$('#fist');
const sctx=skel.getContext('2d');
let front=false, envName='camera';
const ENV_ORDER=['camera','clouds','room3d','space'];

// ---------- camera ----------
async function startCam(){
  if(cam.srcObject){cam.srcObject.getTracks().forEach(t=>t.stop());}
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:front?'user':'environment',width:{ideal:640},height:{ideal:480}}});
  cam.srcObject=stream; await cam.play();
  cam.style.transform=front?'scaleX(-1)':'none';
}

// ---------- 360 environments ----------
const renderer=new THREE.WebGLRenderer({canvas:envCv,antialias:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
const threeCam=new THREE.PerspectiveCamera(75,1,0.1,200); threeCam.position.set(0,1.6,0);
const envs=buildEnvs();
function resize(){
  const W=innerWidth,H=innerHeight; renderer.setSize(W,H,false); threeCam.aspect=W/H; threeCam.updateProjectionMatrix();
  skel.width=W; skel.height=H;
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

// ---------- windows ----------
let zTop=10, winId=0; const W=[];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function place(w){w.el.style.transform=`translate(${w.x-170}px,${w.y-210}px) scale(${w.s})`;}
function mkApp(kind){
  const d=document.createElement('div'); d.className='win';
  let title='', body='';
  if(kind==='browser'){title='🌐 متصفح';body=`<div class="row"><input value="https://en.m.wikipedia.org/wiki/Main_Page"><button data-tap>اذهب</button></div><div class="body" style="flex:1"><iframe src="https://en.m.wikipedia.org/wiki/Main_Page"></iframe></div>`;}
  if(kind==='video'){title='🎬 فيديو';body=`<div class="body"><video loop playsinline src="https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"></video><div class="play" data-tap>▶</div></div>`;}
  if(kind==='notes'){title='📝 ملاحظات';body=`<div class="body"><textarea dir="auto" placeholder="اكتب ملاحظتك…"></textarea></div>`;}
  d.innerHTML=`<div class="bar"><span>${title}</span><span class="x" data-tap>✕</span></div>${body}`;
  if(kind==='browser'){const inp=d.querySelector('input'),fr=d.querySelector('iframe');d.querySelector('.row button').onclick=()=>{let u=inp.value.trim();if(!/^https?:/.test(u))u='https://'+u;fr.src=u;};}
  if(kind==='video'){const v=d.querySelector('video'),p=d.querySelector('.play');p.onclick=()=>{if(v.paused){v.play();p.textContent='⏸';}else{v.pause();p.textContent='▶';}};}
  if(kind==='notes'){const ta=d.querySelector('textarea');ta.value=localStorage.getItem('wa_notes')||'';ta.oninput=()=>localStorage.setItem('wa_notes',ta.value);}
  d.querySelector('.x').onclick=()=>closeWin(w);
  const w={id:++winId,kind,el:d,x:innerWidth/2,y:innerHeight/2,s:0.75,ts:0.75};
  return w;
}
function openWin(kind){
  const existing=W.find(w=>w.kind===kind); if(existing){front_(existing);return;}
  const w=mkApp(kind), n=W.length;
  w.x=innerWidth*(0.28+0.22*(n%3)); w.y=innerHeight*(0.42+0.05*(n%2)); w.s=w.ts=clamp(innerHeight/620,0.5,1.1)*0.9;
  W.push(w); wins.appendChild(w.el); front_(w); place(w);
}
function closeWin(w){const i=W.indexOf(w);if(i>=0)W.splice(i,1);w.el.remove();}
function front_(w){w.el.style.zIndex=++zTop;}

// ---------- dock ----------
const items=[['app','browser','🌐','متصفح'],['app','video','🎬','فيديو'],['app','notes','📝','ملاحظات'],['sep'],
 ['env','camera','📷','غرفتي'],['env','clouds','☁️','غيوم'],['env','room3d','🛋️','غرفة'],['env','space','🌌','فضاء'],['sep'],['flip','','🔄','كاميرا']];
for(const it of items){
  if(it[0]==='sep'){const s=document.createElement('div');s.className='sep';dock.appendChild(s);continue;}
  const b=document.createElement('button');b.dataset.tap='';b.innerHTML=`${it[2]}<small>${it[3]}</small>`;
  if(it[0]==='env')b.dataset.env=it[1];
  b.onclick=()=>{ if(it[0]==='app')openWin(it[1]); else if(it[0]==='env')setEnv(it[1]); else {front=!front;startCam();} };
  dock.appendChild(b);
}

// ---------- hand logic ----------
const CONN=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function mapPt(n){
  const vw=cam.videoWidth||640,vh=cam.videoHeight||480,Wd=innerWidth,Hd=innerHeight;
  const sc=Math.max(Wd/vw,Hd/vh),dw=vw*sc,dh=vh*sc;
  let x=n.x*dw-(dw-Wd)/2, y=n.y*dh-(dh-Hd)/2; if(front)x=Wd-x; return [x,y];
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const slots=[0,1].map(i=>({i,seen:0,pt:[0,0],pinch:false,size:100,grab:null,fistT:0,cur:$('#c'+i)}));
let fistCooldown=0;
function assign(dets,now){
  slots.forEach(s=>s.det=null);
  for(const d of dets){
    let best=null,bd=1e9;
    for(const s of slots){ if(s.det)continue; const dd=(now-s.seen<400)?dist(s.pt,d.pt):(1e8+s.i); if(dd<bd){bd=dd;best=s;} }
    if(best)best.det=d;
  }
}
function pickWin(el){return el&&el.closest?el.closest('.win'):null;}
function handleHands(dets,now){
  assign(dets,now);
  const grabsByWin=new Map();
  for(const s of slots){
    const d=s.det;
    if(!d){ if(s.grab&&now-s.seen>300){s.grab=null;} s.pinch=false; s.cur.style.display='none'; s.fistT=0; continue; }
    s.seen=now; s.pt=d.pt; s.size=d.size;
    const was=s.pinch;
    s.pinch=was? d.ratio<0.5 : d.ratio<0.30;
    s.cur.style.display='block'; s.cur.style.transform=`translate(${d.pt[0]}px,${d.pt[1]}px)`; s.cur.classList.toggle('pinch',s.pinch);
    // hover highlight
    if(!s.pinch){ const el=document.elementFromPoint(d.pt[0],d.pt[1]); const w=pickWin(el); W.forEach(x=>x.el.classList.toggle('hot',x===w)); }
    if(s.pinch&&!was){
      const el=document.elementFromPoint(d.pt[0],d.pt[1]);
      const tap=el&&el.closest&&el.closest('[data-tap]');
      if(tap){ tap.click(); }
      else{
        const w=pickWin(el);
        if(w){const win=W.find(x=>x.el===w); if(win){ front_(win); s.grab={win,ox:win.x-d.pt[0],oy:win.y-d.pt[1],size0:d.size,s0:win.s,d0:null}; }}
      }
    }
    if(!s.pinch&&was)s.grab=null;
    if(s.pinch&&s.grab){ if(!grabsByWin.has(s.grab.win))grabsByWin.set(s.grab.win,[]); grabsByWin.get(s.grab.win).push(s); }
    // fist -> switch world
    if(d.fist&&!s.pinch){ s.fistT+= (s.lastT?now-s.lastT:0); } else s.fistT=0;
    s.lastT=now;
  }
  for(const [win,ss] of grabsByWin){
    if(ss.length>=2){
      const a=ss[0],b=ss[1]; const d=dist(a.pt,b.pt);
      if(!win.d0){win.d0=d;win.sd0=win.s;win.cx0=(a.pt[0]+b.pt[0])/2-win.x;win.cy0=(a.pt[1]+b.pt[1])/2-win.y;}
      win.ts=clamp(win.sd0*d/win.d0,0.25,2.6);
      win.x=(a.pt[0]+b.pt[0])/2-win.cx0; win.y=(a.pt[1]+b.pt[1])/2-win.cy0;
      ss.forEach(s=>{s.grab.size0=s.size;s.grab.s0=win.ts;s.grab.ox=win.x-s.pt[0];s.grab.oy=win.y-s.pt[1];});
    } else {
      const s=ss[0],g=s.grab; win.d0=null;
      win.x=s.pt[0]+g.ox; win.y=s.pt[1]+g.oy;
      // near/far: pull the hand toward your body (hand looks smaller to camera) = window comes closer (bigger)
      const ratio=front? s.size/g.size0 : g.size0/s.size;
      win.ts=clamp(g.s0*Math.pow(ratio,1.3),0.25,2.6);
    }
  }
  for(const w of W){ if(![...grabsByWin.keys()].includes(w))w.d0=null; w.s+=(w.ts-w.s)*0.35; place(w); }
  // fist progress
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
  const pt=[(p[4][0]+p[8][0])/2,(p[4][1]+p[8][1])/2];
  let fist=true; for(const [t,pip] of [[8,6],[12,10],[16,14],[20,18]]){ if(!(dist(p[t],p[0])<dist(p[pip],p[0])*1.05)) fist=false; }
  return {p,size,ratio,pt,fist};
}
function drawSkel(dets){
  sctx.clearRect(0,0,skel.width,skel.height);
  sctx.lineWidth=3;
  for(const d of dets){
    sctx.strokeStyle='rgba(53,224,255,.85)'; sctx.beginPath();
    for(const [a,b] of CONN){sctx.moveTo(d.p[a][0],d.p[a][1]);sctx.lineTo(d.p[b][0],d.p[b][1]);} sctx.stroke();
    sctx.fillStyle='#fff'; for(const q of d.p){sctx.beginPath();sctx.arc(q[0],q[1],4,0,7);sctx.fill();}
  }
}

// ---------- main ----------
let landmarker=null, lastVT=-1, fpsT=performance.now(), frames=0, fps=0;
async function init(){
  if(/nocam/.test(location.hash)){msg.style.display='none';openWin('browser');openWin('video');openWin('notes');setEnv((location.hash.match(/env=(\w+)/)||[0,'camera'])[1]);requestAnimationFrame(loop);return;}
  try{
    await startCam();
  }catch(e){ msg.innerHTML='لم أستطع تشغيل الكاميرا.<br>اسمح للتطبيق باستخدام الكاميرا من إعدادات الجوال ثم افتحه من جديد.<br><small>'+e.name+'</small>'; return; }
  msg.textContent='جاري تحميل تتبّع اليدين…';
  try{
    const fs=await FilesetResolver.forVisionTasks('./lib/wasm');
    const mk=d=>HandLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:'./models/hand_landmarker.task',delegate:d},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:0.5,minTrackingConfidence:0.5});
    try{landmarker=await mk('GPU');}catch(e){landmarker=await mk('CPU');}
  }catch(e){ msg.innerHTML='تعذّر تحميل تتبّع اليدين: '+e.message; return; }
  msg.innerHTML='جاهز ✋<br><small>قرصة بإبهام وسبابة = إمساك النافذة • قرصة بيدين = تكبير/تصغير • اسحب اليد نحوك = تقريب • قبضة ثانية واحدة = تغيير العالم</small>';
  setTimeout(()=>msg.style.display='none',5500);
  openWin('browser'); openWin('video'); openWin('notes');
  setEnv((location.hash.match(/env=(\w+)/)||[0,'camera'])[1]);
  requestAnimationFrame(loop);
}
function loop(t){
  requestAnimationFrame(loop);
  if(cam.readyState>=2 && cam.currentTime!==lastVT && landmarker){
    lastVT=cam.currentTime;
    let res; try{res=landmarker.detectForVideo(cam,t);}catch(e){res=null;}
    const dets=(res&&res.landmarks||[]).map(analyse);
    drawSkel(dets); handleHands(dets,t);
    frames++; if(t-fpsT>1000){fps=frames;frames=0;fpsT=t;}
    hud.textContent=`WA Vision • ${dets.length} يد • ${fps} fps`+(dets.some((d,i)=>slots.some(s=>s.pinch))?' • قرصة':'');
  }
  renderEnv(t);
}
init();
