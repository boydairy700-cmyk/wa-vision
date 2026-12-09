import * as THREE from './lib/three.module.min.js';
import {buildEnvs} from './envs.js';
import {createHand} from './hand3d.js';
import {createGame} from './game.js';

const $=s=>document.querySelector(s);
const cam=$('#cam'), envCv=$('#env'), handCv=$('#hand3d'), wins=$('#wins'), dock=$('#dock'), hud=$('#hud'), msg=$('#msg'), fistEl=$('#fist');
let front=false, envName='camera';
const hand3=createHand(handCv);
const gameRoot=document.createElement('div'); gameRoot.id='game'; document.body.appendChild(gameRoot);
let gameOn=false, gameMode='tower';
const game=createGame(gameRoot,()=>{gameOn=false;wins.style.display='';dock.style.display='';hud.style.display='';showHome(true);});
function openGame(mode){ updateView(); { const eu=new THREE.Euler().setFromQuaternion(qView,'YXZ'); qEnvG.setFromAxisAngle(YAX,-eu.y); } gpos.set(0,0,0); gameMode=mode||'tower'; gameOn=true; wins.style.display='none'; dock.style.display='none'; hud.style.display='none'; showHome(false); game.start(mode||'tower'); }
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

// ---------- device orientation -> world view (shared by 360 worlds and pinned windows) ----------
const zee=new THREE.Vector3(0,0,1), YAX=new THREE.Vector3(0,1,0), euler=new THREE.Euler(), q0=new THREE.Quaternion(), q1=new THREE.Quaternion(-Math.sqrt(0.5),0,0,Math.sqrt(0.5));
const qRaw=new THREE.Quaternion(), qDev=new THREE.Quaternion(), qView=new THREE.Quaternion(), qViewInv=new THREE.Quaternion(), qEnv=new THREE.Quaternion(), qFix=new THREE.Quaternion(), qDrag=new THREE.Quaternion();
let haveOri=false, firstOri=true, dragYaw=0, dragPitch=0, lastRenderQ=new THREE.Quaternion(), lastRenderT=0;
addEventListener('deviceorientation',e=>{
  if(e.alpha==null)return; haveOri=true;
  const o=(screen.orientation?screen.orientation.angle:(window.orientation||0))*Math.PI/180;
  euler.set(THREE.MathUtils.degToRad(e.beta),THREE.MathUtils.degToRad(e.alpha),-THREE.MathUtils.degToRad(e.gamma),'YXZ');
  qRaw.setFromEuler(euler); qRaw.multiply(q1); qRaw.multiply(q0.setFromAxisAngle(zee,-o));
  if(firstOri){ qDev.copy(qRaw); const eu=new THREE.Euler().setFromQuaternion(qDev,'YXZ'); qFix.setFromAxisAngle(YAX,-eu.y); firstOri=false; }
  else qDev.slerp(qRaw,0.55);
});
function updateView(){
  if(haveOri){ qDrag.setFromAxisAngle(YAX,dragYaw); qView.copy(qDrag).multiply(qFix).multiply(qDev); }
  else qView.setFromEuler(new THREE.Euler(-dragPitch,dragYaw,0,'YXZ'));
  qViewInv.copy(qView).invert();
}
const VFOV=60; let FOCAL=1;
const _v=new THREE.Vector3();
function project(dir,out){ _v.copy(dir).applyQuaternion(qViewInv); if(_v.z>-0.08){out.vis=false;return;} out.vis=true; out.x=innerWidth/2+_v.x/(-_v.z)*FOCAL; out.y=innerHeight/2-_v.y/(-_v.z)*FOCAL; }
function unproject(x,y){ return new THREE.Vector3((x-innerWidth/2)/FOCAL,-(y-innerHeight/2)/FOCAL,-1).normalize().applyQuaternion(qView); }
function resize2(){ FOCAL=(innerHeight/2)/Math.tan(THREE.MathUtils.degToRad(VFOV/2)); threeCam.fov=VFOV; threeCam.updateProjectionMatrix(); }
addEventListener('resize',resize2); resize2();
// drag to look (fallback when no gyro)
let lookDrag=null;
addEventListener('pointerdown',e=>{ if(!haveOri && (e.target===document.body||e.target===envCv||e.target===wins)){lookDrag={x:e.clientX,y:e.clientY};} });
addEventListener('pointermove',e=>{ if(!lookDrag)return; dragYaw+=(e.clientX-lookDrag.x)*0.005; dragPitch=THREE.MathUtils.clamp(dragPitch+(e.clientY-lookDrag.y)*0.004,-1.2,1.2); lookDrag={x:e.clientX,y:e.clientY}; });
addEventListener('pointerup',()=>{lookDrag=null;});

function getEnv(name){ if(!envs[name]&&envs['mk_'+name])envs['mk_'+name](); return envs[name]; }
function setEnv(name){
  envName=name; updateView();
  const eu=new THREE.Euler().setFromQuaternion(qView,'YXZ'); qEnv.setFromAxisAngle(YAX,-eu.y); // new world starts in front of you
  const isCam=name==='camera';
  envCv.style.display=isCam?'none':'block'; cam.style.opacity=isCam?'1':'0';
  hand3.clear();
  document.querySelectorAll('#dock button[data-env]').forEach(b=>b.classList.toggle('on',b.dataset.env===name));
  lastRenderT=0;
}
function renderEnv(t){
  if(envName==='camera')return;
  const e=getEnv(envName); if(!e)return;
  const moved=lastRenderQ.angleTo(qView)>0.0008;
  if(!moved && t-lastRenderT<90)return;
  lastRenderT=t; lastRenderQ.copy(qView);
  e.update(t/1000);
  threeCam.quaternion.copy(qEnv).multiply(qView); threeCam.position.copy(pos);
  renderer.render(e.scene,threeCam);
}

// ---------- windows (visionOS style) ----------
let zTop=10, winId=0; const W=[];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const BW=340,BH=400; // base window size (content) ; total height = BH+40
function place(w){
  if(w.vis===false){ if(!w.hid){w.el.style.display='none';w.hid=true;} return; }
  if(w.hid){w.el.style.display='';w.hid=false;}
  const t=`translate(${(w.x-BW/2).toFixed(1)}px,${(w.y-(BH+40)/2).toFixed(1)}px) scale(${w.s.toFixed(3)})`;
  if(t!==w.lt){w.el.style.transform=t;w.lt=t;}
}
const svg=(p,sz=30)=>`<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const IC={
 ybrand:'<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>',
 gbrand:'<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M12 0C8.21 0 4.831 1.757 2.632 4.501l3.953 6.848A5.454 5.454 0 0 1 12 6.545h10.691A12 12 0 0 0 12 0zM1.931 5.47A11.943 11.943 0 0 0 0 12c0 6.012 4.42 10.991 10.189 11.864l3.953-6.847a5.45 5.45 0 0 1-6.865-2.29zm13.342 2.166a5.446 5.446 0 0 1 1.45 7.09l.002.001h-.002l-5.344 9.257c.206.01.413.016.621.016 6.627 0 12-5.373 12-12 0-1.54-.29-3.011-.818-4.364zM12 16.364a4.364 4.364 0 1 1 0-8.728 4.364 4.364 0 0 1 0 8.728Z"/></svg>',
 mbrand:'<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M19.527 4.799c1.212 2.608.937 5.678-.405 8.173-1.101 2.047-2.744 3.74-4.098 5.614-.619.858-1.244 1.75-1.669 2.727-.141.325-.263.658-.383.992-.121.333-.224.673-.34 1.008-.109.314-.236.684-.627.687h-.007c-.466-.001-.579-.53-.695-.887-.284-.874-.581-1.713-1.019-2.525-.51-.944-1.145-1.817-1.79-2.671L19.527 4.799zM8.545 7.705l-3.959 4.707c.724 1.54 1.821 2.863 2.871 4.18.247.31.494.622.737.936l4.984-5.925-.029.01c-1.741.601-3.691-.291-4.392-1.987a3.377 3.377 0 0 1-.209-.716c-.063-.437-.077-.761-.004-1.198l.001-.007zM5.492 3.149l-.003.004c-1.947 2.466-2.281 5.88-1.117 8.77l4.785-5.689-.058-.05-3.607-3.035zM14.661.436l-3.838 4.563a.295.295 0 0 1 .027-.01c1.6-.551 3.403.15 4.22 1.626.176.319.323.683.377 1.045.068.446.085.773.012 1.22l-.003.016 3.836-4.561A8.382 8.382 0 0 0 14.67.439l-.009-.003zM9.466 5.868L14.162.285l-.047-.012A8.31 8.31 0 0 0 11.986 0a8.439 8.439 0 0 0-6.169 2.766l-.016.018 3.665 3.084z"/></svg>',
 wbrand:'<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M12.09 13.119c-.936 1.932-2.217 4.548-2.853 5.728-.616 1.074-1.127.931-1.532.029-1.406-3.321-4.293-9.144-5.651-12.409-.251-.601-.441-.987-.619-1.139-.181-.15-.554-.24-1.122-.271C.103 5.033 0 4.982 0 4.898v-.455l.052-.045c.924-.005 5.401 0 5.401 0l.051.045v.434c0 .119-.075.176-.225.176l-.564.031c-.485.029-.727.164-.727.436 0 .135.053.33.166.601 1.082 2.646 4.818 10.521 4.818 10.521l.136.046 2.411-4.81-.482-1.067-1.658-3.264s-.318-.654-.428-.872c-.728-1.443-.712-1.518-1.447-1.617-.207-.023-.313-.05-.313-.149v-.468l.06-.045h4.292l.113.037v.451c0 .105-.076.15-.227.15l-.308.047c-.792.061-.661.381-.136 1.422l1.582 3.252 1.758-3.504c.293-.64.233-.801.111-.947-.07-.084-.305-.22-.812-.24l-.201-.021c-.052 0-.098-.015-.145-.051-.045-.031-.067-.076-.067-.129v-.427l.061-.045c1.247-.008 4.043 0 4.043 0l.059.045v.436c0 .121-.059.178-.193.178-.646.03-.782.095-1.023.439-.12.186-.375.589-.646 1.039l-2.301 4.273-.065.135 2.792 5.712.17.048 4.396-10.438c.154-.422.129-.722-.064-.895-.197-.172-.346-.273-.857-.295l-.42-.016c-.061 0-.105-.014-.152-.045-.043-.029-.072-.075-.072-.119v-.436l.059-.045h4.961l.041.045v.437c0 .119-.074.18-.209.18-.648.03-1.127.18-1.443.421-.314.255-.557.616-.736 1.067 0 0-4.043 9.258-5.426 12.339-.525 1.007-1.053.917-1.503-.031-.571-1.171-1.773-3.786-2.646-5.71l.053-.036z"/></svg>',
 ibrand:'<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg>',
 tbrand:'<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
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
 store:svg('<path d="M5 8h14l-1 11H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M10.2 12.6v3l3-1.5z" fill="currentColor"/>'),
 roomi:svg('<path d="M4 20V9l8-5 8 5v11z"/><path d="M8 20v-6h8v6"/><path d="M14 8l3 3"/>'),
 down:svg('<path d="M6 9l6 6 6-6"/>'), up:svg('<path d="M6 15l6-6 6 6"/>')
};
const APPS={
 yt:{t:'يوتيوب',g:'linear-gradient(160deg,#ff4e4e,#c4000f)',ic:'ybrand',url:'https://m.youtube.com/'},
 browser:{t:'جوجل',g:'linear-gradient(160deg,#5b9bff,#1a57d6)',ic:'gbrand',url:'https://www.google.com/webhp?igu=1'},
 maps:{t:'خرائط',g:'linear-gradient(160deg,#4fd18b,#0a8f4a)',ic:'mbrand',url:'https://maps.google.com/maps?q=Muscat&output=embed'},
 wiki:{t:'ويكيبيديا',g:'linear-gradient(160deg,#6b6f78,#23262e)',ic:'wbrand',url:'https://ar.m.wikipedia.org/'},
 insta:{t:'انستغرام',g:'linear-gradient(160deg,#feda75,#d62976 45%,#4f5bd5)',ic:'ibrand',url:'https://www.instagram.com/'},
 tiktok:{t:'تيك توك',g:'linear-gradient(160deg,#2b2b2b,#000)',ic:'tbrand',url:'https://www.tiktok.com/'},
 video:{t:'فيديو',g:'linear-gradient(160deg,#b58bff,#6a3df0)',ic:'video'},
 draw:{t:'رسم',g:'linear-gradient(160deg,#ffc15a,#f2711c)',ic:'draw'},
 room:{t:'غرفة التفاعل',g:'linear-gradient(160deg,#ffcf6b,#e07a2b)',ic:'roomi'},
 store:{t:'متجر الألعاب',g:'linear-gradient(160deg,#37d6a0,#0c7bd6)',ic:'store'},
 clock:{t:'ساعة',g:'linear-gradient(160deg,#5b6275,#1e2230)',ic:'clock'}
};

const GAMES=[
 {n:'برج الكتل',c:'فيزياء',g:'linear-gradient(160deg,#ffb15a,#e5481c)',e:'🧱',r:'4.8',st:'جاهزة'},
 {n:'رمي الكرات',c:'فيزياء',g:'linear-gradient(160deg,#5bd0ff,#2a62e0)',e:'🏀',r:'4.7',st:'قريباً'},
 {n:'سباق الفضاء',c:'سباق',g:'linear-gradient(160deg,#9a6bff,#2a1a7a)',e:'🚀',r:'4.6',st:'قريباً'},
 {n:'غوص عميق',c:'استكشاف',g:'linear-gradient(160deg,#3ee0c0,#0a6a8f)',e:'🐠',r:'4.5',st:'قريباً'},
 {n:'قناص',c:'مهارة',g:'linear-gradient(160deg,#ff7a7a,#a3162c)',e:'🎯',r:'4.8',st:'جاهزة',m:'sniper'},
 {n:'معركة الأسلحة',c:'حركة',g:'linear-gradient(160deg,#6b7280,#1f2937)',e:'🔫',r:'4.7',st:'جاهزة',m:'fight'},
 {n:'بناء عالم',c:'إبداع',g:'linear-gradient(160deg,#8fe06a,#2f8f3c)',e:'🧊',r:'4.6',st:'قريباً'}];
function storeHTML(){
  const cats=['الكل','فيزياء','سباق','مهارة','استكشاف'];
  return `<div class="store"><div class="shead"><b>متجر الألعاب</b><span>مجاناً • بيديك فقط</span></div>
  <div class="feat"><div class="fg">🧱</div><div class="ft"><small>لعبة الأسبوع</small><b>برج الكتل</b><span>اقرص، ارمِ، وأسقط البرج</span></div><div class="pbtn" data-tap>العب</div></div>
  <div class="chips">${cats.map((c,i)=>`<i data-tap class="${i?'':'on'}">${c}</i>`).join('')}</div>
  <div class="grid">${GAMES.map(g=>`<div class="gc"><div class="gi" style="background:${g.g}">${g.e}</div><div class="gn">${g.n}</div><div class="gs">${g.c} • ★${g.r}</div><div class="gb ${g.st==='جاهزة'?'rdy':''}" data-m="${g.m||'tower'}" data-tap>${g.st==='جاهزة'?'العب':'قريباً'}</div></div>`).join('')}</div></div>`;
}
function mkApp(kind){
  const d=document.createElement('div'); d.className='win';
  let inner='';
  if(APPS[kind].url) inner=`<iframe src="${APPS[kind].url}" allow="autoplay; fullscreen; encrypted-media"></iframe>`;
  if(kind==='video') inner=`<video loop playsinline src="https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"></video><div class="play" data-tap>▶</div>`;
  if(kind==='draw') inner=`<canvas data-draw width="320" height="330"></canvas><div class="pal">${['#ffffff','#ff5a5a','#ffd24d','#4dd2ff','#6ee27a'].map(c=>`<b data-tap data-c="${c}" style="background:${c}"></b>`).join('')}<u data-tap>مسح</u></div>`;
  if(kind==='store') inner=storeHTML();
  if(kind==='clock') inner=`<div class="clk"><div class="big"></div><div class="dt"></div></div>`;
  d.innerHTML=`<div class="ttl">${APPS[kind].t}</div><span class="pill"></span><div class="content"><div class="card ${['video','draw','clock','store'].includes(kind)?'tr':''}">${inner}</div></div><div class="below"><span class="xx" data-tap></span><span class="grab"></span><span class="rz"></span></div>`;
  const w={id:++winId,kind,el:d,x:innerWidth/2,y:innerHeight/2,s:0.5,ts:0.5};
  d.querySelector('.xx').onclick=()=>closeWin(w);
  if(kind==='store') d.querySelectorAll('.pbtn,.gb.rdy').forEach(b=>b.onclick=()=>openGame(b.dataset.m||'tower'));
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
  if(kind==='room'){ openGame('room'); return; }
  const ex=W.find(w=>w.kind===kind); if(ex){front_(ex);showHome(false);return;}
  const w=mkApp(kind), n=W.length;
  w.s=w.ts=clamp(innerHeight*0.72/(BH+40),0.35,1.1);
  w.x=innerWidth*(0.5+0.27*((n%3)-1)); w.y=innerHeight*0.42;
  updateView(); w.dir=unproject(w.x,w.y); w.pv={}; W.push(w); wins.appendChild(w.el); front_(w); place(w); showHome(false);
}
function closeWin(w){const i=W.indexOf(w);if(i>=0)W.splice(i,1);if(w.timer)clearInterval(w.timer);w.el.remove();}
function front_(w){w.el.style.zIndex=++zTop;}

// ---------- Home view + dock ----------
const home=document.createElement('div');home.id='home';
const _ak=Object.keys(APPS); const _tile=k=>`<div class="app" data-tap data-app="${k}"><i style="background:${APPS[k].g}">${IC[APPS[k].ic]}</i><span>${APPS[k].t}</span></div>`;
home.innerHTML=`<div class="hrow">${_ak.slice(0,5).map(_tile).join('')}</div><div class="hrow">${_ak.slice(5).map(_tile).join('')}</div>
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
  const offs=[[0,0],[20,0],[-20,0],[0,20],[0,-20],[36,0],[-36,0],[0,36],[0,-36],[26,26],[-26,26],[26,-26],[-26,-26],[48,0],[-48,0],[0,48],[0,-48]];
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
    s.seen=now; s.size=d.size; s.fist=d.fist; s.tip=d.tip; s.thumb=d.thumb; s.lmT=d.p; s.wdT=d.wd; s.hl=d.hl;
    if(!s.pinch){
      s.tgt=d.tip; if(d.ratio>0.75||!s.preTip)s.preTip=d.tip;
      s.pc = d.ratio<0.6 ? s.pc+(d.ratio<0.42?2:1) : 0;
      if(s.pc>=2){ s.pinch=true; s.rc=0; s.anchor=s.preTip||d.tip; s.base0=d.base; s.pt=s.anchor.slice(); s.tgt=s.anchor.slice(); s.started=true; }
    } else {
      s.tgt=[s.anchor[0]+(d.base[0]-s.base0[0]), s.anchor[1]+(d.base[1]-s.base0[1])];
      s.rc = d.ratio>0.88 ? s.rc+1 : 0;
      if(s.rc>=2){ s.pinch=false; s.pc=0; s.released=true; }
    }
  }
}

// ---------- walking (hands only): hover a pad button ----------
const pos=new THREE.Vector3(0,0,0), gpos=new THREE.Vector3(0,0,0), qEnvG=new THREE.Quaternion(); let lastMv=0;
const LIM={room3d:[1.8,1.0,1.8],space:[6,4,6],clouds:[3,3,3],camera:[0,0,0]};
function doMove(m,now){
  const dt=Math.min(0.05,(now-(lastMv||now))/1000); lastMv=now; const sp=1.4*dt;
  const e=new THREE.Euler().setFromQuaternion(qView,'YXZ'); const yaw=e.y; const fx=-Math.sin(yaw), fz=-Math.cos(yaw);
  const p=gameOn?gpos:pos;
  if(m==='f'){p.x+=fx*sp;p.z+=fz*sp;} else if(m==='b'){p.x-=fx*sp;p.z-=fz*sp;}
  else if(m==='l'){p.x+=fz*sp;p.z-=fx*sp;} else if(m==='r'){p.x-=fz*sp;p.z+=fx*sp;}
  else if(m==='u')p.y+=sp; else if(m==='d')p.y-=sp;
  const L=gameOn?[4,1.2,2.5]:(LIM[envName]||[2,2,2]); p.x=clamp(p.x,-L[0],L[0]); p.y=clamp(p.y,-L[1],L[1]); p.z=clamp(p.z,-L[2],L[2]);
  if(gameOn){p.y=Math.max(p.y,-1.0);}
}
const mvPad=document.createElement('div'); mvPad.id='mvpad';
mvPad.innerHTML=[['u','▲','علو'],['f','⬆','أمام'],['d','▼','نزول'],['l','⬅','يسار'],['b','⬇','خلف'],['r','➡','يمين']].map(b=>`<i data-tap data-mv="${b[0]}"><b>${b[1]}</b><small>${b[2]}</small></i>`).join('');
document.body.appendChild(mvPad);
const pose=document.createElement('div'); pose.id='pose'; document.body.appendChild(pose);
let poseT=0;
function updatePose(now){
  if(now-trackT>1000){trackFps=trackN*1000/(now-trackT);trackN=0;trackT=now;}
  if(now-poseT<250)return; poseT=now;
  const live=slots.filter(s=>now-s.seen<400);
  let t;
  if(!live.length){ t=(now-lastSeenAny>1500)?'🖐 لا أرى يدك: ضعها أمام الكاميرا، بعيدة قليلاً وبإضاءة جيدة':'…'; }
  else { const s=live[0]; t=s.pinch?'🤏 قرصة':(s.fist?'✊ قبضة':'🖐 يد مفتوحة'); }
  if(live.length)lastSeenAny=now;
  pose.textContent=t+'  •  تتبع '+Math.round(trackFps)+' ص/ث'+(gameOn||envName!=='camera'?'  •  خطوات '+stepCount:'');
  pose.classList.toggle('bad',!live.length);
  const inWorld=gameOn||envName!=='camera';
  mvPad.style.display='none';
}
let lastSeenAny=0, trackFps=0, trackN=0, trackT=0;

// ---------- real walking: step detection from the phone's motion sensor ----------
let stepQ=0, accLP=9.8, lastStep=0, accHP=0, prevHP=0, armed=true;
addEventListener('devicemotion',e=>{
  const g=e.accelerationIncludingGravity; if(!g||g.x==null)return;
  const m=Math.hypot(g.x,g.y,g.z); accLP+=(m-accLP)*0.08; accHP=m-accLP;
  const now=performance.now();
  if(armed&&prevHP<=2.0&&accHP>2.0&&now-lastStep>340&&now-lastStep<2500+340||(armed&&prevHP<=2.0&&accHP>2.0&&now-lastStep>=340)){ lastStep=now; armed=false; stepQ+=0.2; stepCount++; }
  if(accHP<0.6)armed=true; prevHP=accHP;
});
let stepCount=0;
function applySteps(now){
  if(stepQ<=0.001){ lastMv=now; return; }
  const dt=Math.min(0.05,(now-(lastMv||now))/1000); lastMv=now;
  const d=Math.min(stepQ,1.8*dt); stepQ-=d;
  const e=new THREE.Euler().setFromQuaternion(qView,'YXZ'); const yaw=e.y;
  const p=gameOn?gpos:pos; p.x+=-Math.sin(yaw)*d; p.z+=-Math.cos(yaw)*d;
  const L=gameOn?(gameMode==='room'?[2.2,0,1.2]:(gameMode==='sniper'||gameMode==='fight')?[0.8,0,0.8]:[4,0,3]):(LIM[envName]||[2,2,2]); p.x=clamp(p.x,-L[0],L[0]); p.z=clamp(p.z,-L[2],L[2]);
}
function step(now){ // every display frame
  applySteps(now);
  updateView();
  for(const w of W){ if(!w.held&&w.dir){ project(w.dir,w.pv); w.vis=w.pv.vis; if(w.pv.vis){w.x=w.pv.x;w.y=w.pv.y;} } }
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
    if(s.lmT){ if(!s.sm)s.sm=s.lmT.map(q=>q.slice()); else for(let i=0;i<21;i++){s.sm[i][0]+=(s.lmT[i][0]-s.sm[i][0])*0.4;s.sm[i][1]+=(s.lmT[i][1]-s.sm[i][1])*0.4;} }
    if(s.wdT){ if(!s.smW)s.smW=s.wdT.map(q=>q.slice()); else for(let i=0;i<21;i++){for(let k=0;k<3;k++)s.smW[i][k]+=(s.wdT[i][k]-s.smW[i][k])*0.5;} }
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
    { // hover: dwell-click and walking pad
      const he=hovEl[s.i]; const mv=he&&he.dataset&&he.dataset.mv;
      if(mv&&!s.pinch){ doMove(mv,now); }
      else if(he&&!s.pinch&&!mv&&!he.dataset.nodwell){
        if(s.dEl!==he){ s.dEl=he; s.dT=now; }
        const pr=Math.min(1,(now-s.dT)/900); s.ring.style.setProperty('--p',(pr*360).toFixed(0)+'deg'); s.ring.classList.toggle('dw',pr>0.05);
        if(pr>=1&&now>(s.dCool||0)){ s.dCool=now+900; s.dT=now+900; try{he.click();}catch(e){} }
      } else { s.dEl=null; s.ring.classList.remove('dw'); }
    }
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
  for(const w of W){ const held=grabsByWin.has(w); if(!held)w.d0=null; w.held=held; if(held){w.vis=true; w.dir=unproject(w.x,w.y);} const ds=w.ts-w.s; if(Math.abs(ds)>0.001)w.s+=ds*0.35; place(w); }
  const ft=Math.max(...slots.map(s=>s.fistT));
  if(now<fistCooldown){fistEl.style.display='none';}
  else if(ft>250){fistEl.style.display='block';fistEl.textContent='✊ '+Math.min(100,Math.round(ft/12))+'%';
    if(ft>1200){fistCooldown=now+2000;slots.forEach(s=>s.fistT=0);fistEl.style.display='none';
      setEnv(ENV_ORDER[(ENV_ORDER.indexOf(envName)+1)%ENV_ORDER.length]);}}
  else fistEl.style.display='none';
}
function analyse(lm,wd,hl){
  const p=lm.map(mapPt);
  const size=Math.max(dist(p[0],p[9]),20);
  const ratio=dist(p[4],p[8])/size;
  let fist=true; for(const [t,pip] of [[8,6],[12,10],[16,14],[20,18]]){ if(!(dist(p[t],p[0])<dist(p[pip],p[0])*1.05)) fist=false; }
  return {size,ratio,tip:p[8],thumb:p[4],base:p[5],fist,p,wd,hl};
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
      else if(m.type==='res'){ lastMs=m.ms; fresh=m; trackN++;  busy=false; frames++; pump(); }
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
  if(/nocam/.test(location.hash)){msg.style.display='none';showHome(true);setEnv((location.hash.match(/env=(\w+)/)||[0,'camera'])[1]);if(/gameopen/.test(location.hash)){openGame(/sniper/.test(location.hash)?'sniper':/fight/.test(location.hash)?'fight':/room/.test(location.hash)?'room':'tower');}else if(/storeopen/.test(location.hash)){openWin('store');}else if(/open/.test(location.hash)){openWin('draw');openWin('browser');}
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
  if(fresh){ const m=fresh; fresh=null; feed(m.hands.map((lm,i)=>analyse(lm,m.world&&m.world[i],m.hand&&m.hand[i])),t); }
  step(t); updatePose(t);
  if(gameOn){ let inp=slots.map(s=>({pt:(s.sm&&s.pinch)?[(s.sm[4][0]+s.sm[8][0])/2,(s.sm[4][1]+s.sm[8][1])/2]:s.pt,pinch:s.pinch,vis:s.vis}));
    if(/fakethrow/.test(location.hash)){ window.__t0=window.__t0||t; const e=t-window.__t0; if(e>800&&e<1100){const k=(e-800)/300; inp[0]={pt:[400,295-170*k],pinch:true,vis:true};} }
    game.frame(t,inp,{q:qEnvG.clone().multiply(qView),p:gpos}); }
  drawHands();
  if(t-fpsT>1000){ hud.textContent=`${frames}fps • ${Math.round(lastMs)}ms`; frames=0; fpsT=t; }
  renderEnv(t);
  if(ready&&!busy)pump();
}

// ---------- virtual hand (only inside 360 worlds): soft ghost hand, no skeleton ----------
const CHAINS=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
let handWas=false;
function drawHands(){
  if(envName==='camera'){ if(handWas){hand3.clear();handWas=false;} return; }
  const list=slots.map(s=>((s.vis||s.fake)&&s.sm&&s.smW)?{P:s.sm,W:s.smW,label:s.hl||'Right',front:front}:null);
  const any=list.some(Boolean);
  if(!any&&!handWas)return;
  hand3.update(list); handWas=any;
}

// ---------- tutorial (Arabic, animated, hand-driven) ----------
const TUT=[
 {t:'ارفع يدك أمام الكاميرا',d:'أبعد يدك عن الكاميرا قليلاً بحيث تظهر كاملة. ستظهر دائرة صغيرة عند أصابعك.',svg:'<g class="fl"><rect x="50" y="62" width="60" height="48" rx="16"/><rect x="52" y="22" width="9" height="46" rx="5"/><rect x="65" y="14" width="9" height="52" rx="5"/><rect x="78" y="16" width="9" height="50" rx="5"/><rect x="91" y="24" width="9" height="44" rx="5"/><rect x="26" y="66" width="30" height="9" rx="5" transform="rotate(-35 40 70)"/></g>'},
 {t:'اضغط = قرصة',d:'قرّب الإبهام من السبابة حتى يلمسا بعضهما، مثل ما تضغط زر. وافتحهما لتترك.',svg:'<circle class="ringp" cx="80" cy="60" r="14"/><rect class="tA" x="30" y="55" width="40" height="12" rx="6"/><rect class="tB" x="90" y="55" width="40" height="12" rx="6"/>'},
 {t:'حرّك النافذة',d:'اقرص على النافذة واستمر بالقرص وحرّك يدك. أفلت لتثبّتها في مكانها.',svg:'<g class="mv"><rect x="40" y="30" width="80" height="60" rx="10"/><circle cx="80" cy="60" r="8" class="dotw"/></g>'},
 {t:'كبّر وصغّر',d:'اقرص الدائرة الصغيرة أسفل يمين النافذة واسحبها، أو اقرص النافذة بيديك الاثنتين وباعد بينهما. اسحب يدك نحوك لتقريب النافذة.',svg:'<g class="sc"><rect x="45" y="30" width="70" height="50" rx="9"/></g><circle class="dotw" cx="125" cy="90" r="7"/>'},
 {t:'غيّر العالم',d:'اضغط زر الشبكة بالأسفل ثم اختر غيوم أو غرفة أو فضاء. أو اقبض يدك (قبضة) ثانية ونصف لتبديل العالم.',svg:'<g class="fi"><circle cx="80" cy="60" r="26"/><circle cx="80" cy="60" r="38" class="pr"/></g>'},
 {t:'ثبّت النوافذ على الحائط',d:'ضع النافذة في مكان ثم دُر بالجوال: تبقى في مكانها بالغرفة. وإذا مشيت بخطوات حقيقية تتحرك أنت داخل العالم.',svg:'<g class="pn"><rect x="62" y="35" width="40" height="30" rx="6"/></g><path class="wl" d="M10 100 H150"/>'}
];
const tut=document.createElement('div'); tut.id='tut'; document.body.appendChild(tut);
let tutI=0, tutTimer=null;
function renderTut(){
  const st=TUT[tutI];
  tut.innerHTML=`<div class="tbox"><svg viewBox="0 0 160 120" class="tsvg">${st.svg}</svg><div class="tt">${st.t}</div><div class="td">${st.d}</div><div class="tdots">${TUT.map((_,i)=>`<b class="${i===tutI?'on':''}"></b>`).join('')}</div><div class="tbtn"><span data-tap id="tskip">تخطي</span><span data-tap id="tnext">${tutI===TUT.length-1?'ابدأ':'التالي'}</span></div></div>`;
  document.getElementById('tnext').onclick=()=>{ if(tutI>=TUT.length-1)closeTut(); else {tutI++;renderTut();restartTutTimer();} };
  document.getElementById('tskip').onclick=closeTut;
}
function restartTutTimer(){ clearInterval(tutTimer); tutTimer=setInterval(()=>{ if(tutI<TUT.length-1){tutI++;renderTut();} },9000); }
function openTut(){ tutI=0; showHome(false); tut.style.display='flex'; renderTut(); restartTutTimer(); }
function closeTut(){ clearInterval(tutTimer); tut.style.display='none'; localStorage.setItem('wa_tut','1'); showHome(true); }
dbtn('dhelp','<b style="font-size:20px">؟</b>',openTut);
if(!localStorage.getItem('wa_tut')&&!/notut/.test(location.hash))setTimeout(openTut,3200);

if(/realhand/.test(location.hash)){
  const hi=+(location.hash.match(/realhand=(\d)/)||[0,0])[1];
  document.body.style.background='url(wh.jpg) center/100% 100% no-repeat';
  fetch('test_mp.json').then(r=>r.json()).then(d=>{ const k=hi; const W0=innerWidth,H0=innerHeight; slots.forEach((s,i)=>{ if(i>0)return; s.sm=d.lm[k].map(p=>[p[0]*W0,p[1]*H0]); s.smW=d.world[k]; s.hl=d.hand[k]; s.fake=true; s.pt=[0,0]; }); });
}
if(/fakehand/.test(location.hash)){
  const pm=(location.hash.match(/pose=(\w+)/)||[0,'open'])[1];
  const mk=(curls,thumb,mir,ang)=>{ // synthetic landmarks: foreshortened fingers
    const w=[560,300], S=1, P=[w.slice()]; const cx=(x,y)=>[w[0]+(mir?-1:1)*x*S, w[1]-y*S];
    P[1]=cx(-25,25);P[2]=cx(thumb[0][0],thumb[0][1]);P[3]=cx(thumb[1][0],thumb[1][1]);P[4]=cx(thumb[2][0],thumb[2][1]);
    const bx=[-18,-3,12,27], by=[120,125,120,108], L=[[43,26,20],[48,28,21],[44,26,20],[36,20,17]], sp=[-0.12,-0.02,0.07,0.17];
    for(let f=0;f<4;f++){ const c=curls[f]; let x=bx[f],y=by[f]; P[5+f*4]=cx(x,y); let pitch=0; const pit=[c*1.25,c*1.25+c*0.9,c*1.25+c*1.8];
      for(let k=0;k<3;k++){ const l=L[f][k]*Math.cos(Math.min(pit[k],2.6)); x+=Math.sin(sp[f])*l; y+=Math.cos(sp[f])*l; P[6+f*4+k]=cx(x,y); } }
    return P; };
  const open=[0,0,0,0], poses={open:[open,[[-45,60],[-62,85],[-72,105]]],fist:[[1,1,1,1],[[-30,75],[-8,95],[8,105]]],point:[[0,1,1,1],[[-30,75],[-8,95],[8,105]]],pinch:[[.35,0,0,0],[[-40,70],[-30,105],[-20,125]]],left:[open,[[-45,60],[-62,85],[-72,105]]]};
  const pp=poses[pm]||poses.open; slots[0].sm=mk(pp[0],pp[1],pm==='left'); slots[0].fake=true; slots[0].pt=[528,88]; }
init();
