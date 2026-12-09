// Realistic 3D hand (CC0 rigged hand model, reduced to ~6k triangles) driven by tracked landmarks.
import * as THREE from './lib/three.module.min.js';
import {GLTFLoader} from './lib/GLTFLoader.js';
const FING={index:[5,'Index'],middle:[9,'Middle'],ring:[13,'Ring'],pinky:[17,'Pinky']};
const MCP_LEN=0.121; // wrist -> middle MCP in model units
export function createHand(canvas){
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'});
  renderer.setPixelRatio(1); renderer.setClearColor(0,0);
  const scene=new THREE.Scene(), cam=new THREE.OrthographicCamera(0,1,1,0,-5000,5000);
  scene.add(new THREE.HemisphereLight(0xffffff,0x8a7a70,1.5));
  const dl=new THREE.DirectionalLight(0xfff2e0,2.2); dl.position.set(-0.5,0.8,1); scene.add(dl);
  const hands=[]; let ready=false, tpl=null, W=1,H=1;
  function size(){ W=innerWidth; H=innerHeight; renderer.setSize(W,H,false); cam.right=W; cam.top=H; cam.updateProjectionMatrix(); }
  size(); addEventListener('resize',size);
  function rig(root){
    const b={}; root.traverse(o=>{ if(o.isBone)b[o.name.replace('mixamorigRightHand','')]=o; });
    const rz={}; for(const k in b){ const q=b[k].quaternion; rz[k]=2*Math.asin(Math.max(-1,Math.min(1,q.z))); }
    const rest={}; for(const k in b)rest[k]=b[k].quaternion.clone();
    const len={}; for(const k in b)len[k]=b[k].position.length();
    return {b,rz,rest,len};
  }
  for(let i=0;i<2;i++){ const root=new THREE.Group(); root.visible=false; scene.add(root); hands.push({root,rig:null,ready:false}); }
  hands.forEach(h=>{ new GLTFLoader().load('./models/hand.glb',gg=>{ const m=gg.scene; m.traverse(o=>{ if(o.isMesh){o.frustumCulled=false; (Array.isArray(o.material)?o.material:[o.material]).forEach(mm=>mm.side=THREE.DoubleSide);} }); h.root.add(m); { const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.028,0.038,0.9,14,1,true),new THREE.MeshStandardMaterial({color:0xa5775f,roughness:.8,side:THREE.DoubleSide})); arm.position.set(0,-0.43,-0.01); h.root.add(arm); } h.rig=rig(m); h.ready=true; ready=true; }); });
  const tq=new THREE.Quaternion(), tq2=new THREE.Quaternion(), v1=new THREE.Vector3(), v2=new THREE.Vector3();
  const FN=[['Index',5],['Middle',9],['Ring',13],['Pinky',17]];
  function chainSpec(){ const L=[]; for(const [n,m] of FN){ L.push([n+'Metacarpal',0,m],[n+'1',m,m+1],[n+'2',m+1,m+2],[n+'3',m+2,m+3]); } L.push(['Thumb1',1,2],['Thumb2',2,3],['Thumb3',3,4]); return L; }
  const SPEC=chainSpec();
  function prep(r){ // cumulative rest orientation of each bone in the hand frame
    r.QR={}; r.RD={}; r.QC={};
    const hand=r.b['']; const ident=new THREE.Quaternion();
    for(const k in r.b){ const chain=[]; let o=r.b[k]; while(o&&o!==hand){ chain.unshift(o); o=o.parent; } const q=new THREE.Quaternion(); chain.forEach(c=>q.multiply(c.quaternion)); r.QR[k]=q.clone(); r.RD[k]=new THREE.Vector3(0,1,0).applyQuaternion(q); }
    r.parentKey={}; for(const k in r.b){ const p=r.b[k].parent; let pk=null; for(const kk in r.b) if(r.b[kk]===p){pk=kk;break;} r.parentKey[k]=pk; }
    r.copy=[['DEF_Index_DIP_volume','Index3'],['DEF_Index_PIP_volume','Index2'],['DEF_Middle_DIP_volume','Middle3'],['DEF_Middle_PIP_volume','Middle2'],['DEF_Ring_DIP_volume','Ring3'],['DEF_Ring_PIP_volume','Ring2'],['DEF_Pinky_DIP_volume','Pinky3'],['DEF_Pinky_PIP_volume','Pinky2'],['DEF_Thumb_IP_volume','Thumb3'],['DEF_Thumb_MCP_volume','Thumb2']];
  }
  const X=new THREE.Vector3(), Y=new THREE.Vector3(), Z=new THREE.Vector3(), M4=new THREE.Matrix4();
  function pose(h,P,Wd,label,front){
    const r=h.rig; if(!r.QR)prep(r);
    // world landmarks -> y-up, z toward viewer
    const w=Wd.map(p=>new THREE.Vector3((front?-1:1)*p[0],-p[1],-p[2]));
    Y.subVectors(w[9],w[0]).normalize(); X.subVectors(w[17],w[5]); X.addScaledVector(Y,-X.dot(Y)).normalize(); Z.crossVectors(X,Y).normalize();
    const left=front?(label==='Left'):(label==='Right'); // true when the on-screen hand is a LEFT hand
    // px per metre from the screen-space length of wrist->middle MCP
    const dx=P[9][0]-P[0][0], dy=P[9][1]-P[0][1], pl=Math.hypot(dx,dy), wl=Math.hypot(Wd[9][0]-Wd[0][0],Wd[9][1]-Wd[0][1]), w3=Math.hypot(Wd[9][0]-Wd[0][0],Wd[9][1]-Wd[0][1],Wd[9][2]-Wd[0][2]);
    if(wl>0.03&&pl>8){ h.ppm=h.ppm?h.ppm+(pl/wl-h.ppm)*0.3:pl/wl; } else if(!h.ppm)h.ppm=pl/Math.max(w3,0.05);
    const sc=h.ppm*Math.max(w3,0.05)/MCP_LEN;
    const zs=left?-1:1;
    M4.makeBasis(X.clone().multiplyScalar(sc),Y.clone().multiplyScalar(sc),Z.clone().multiplyScalar(sc*zs)); M4.setPosition(P[0][0],H-P[0][1],0);
    h.root.matrixAutoUpdate=false; h.root.matrix.copy(M4); h.root.matrixWorldNeedsUpdate=true;
    // drive bones by aiming each at the next landmark
    const cur={}; const ident=new THREE.Quaternion();
    for(const [key,a,b] of SPEC){
      const bone=r.b[key]; if(!bone)continue;
      v1.subVectors(w[b],w[a]); if(v1.lengthSq()<1e-8)continue; v1.normalize();
      v2.set(v1.dot(X),v1.dot(Y),zs*v1.dot(Z)).normalize();
      tq.setFromUnitVectors(r.RD[key],v2).multiply(r.QR[key]); // target orientation in hand frame
      const pk=r.parentKey[key]; const qp=(pk&&cur[pk])?cur[pk]:(pk?r.QR[pk]:ident);
      tq2.copy(qp).invert().multiply(tq);
      bone.quaternion.slerp(tq2,0.65); cur[key]=qp.clone().multiply(bone.quaternion);
    }
    for(const [d,s] of r.copy){ if(r.b[d]&&r.b[s])r.b[d].quaternion.copy(r.b[s].quaternion); }
  }
  return {
    ready:()=>ready,
    update(list){ // list[i]={P,W,label,front} or null
      let any=false;
      hands.forEach((h,i)=>{ const P=list[i]; if(!h.ready)return; if(!P){h.root.visible=false;return;} h.root.visible=true; any=true; pose(h,P.P,P.W,P.label,P.front); });
      if(any)renderer.render(scene,cam); else renderer.clear();
    },
    clear(){ hands.forEach(h=>h.root.visible=false); renderer.clear(); }
  };
}
