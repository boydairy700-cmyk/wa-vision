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
  hands.forEach(h=>{ new GLTFLoader().load('./models/hand.glb',gg=>{ const m=gg.scene; m.traverse(o=>{ if(o.isMesh){o.frustumCulled=false; (Array.isArray(o.material)?o.material:[o.material]).forEach(mm=>mm.side=THREE.DoubleSide);} }); h.root.add(m); { const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.036,0.05,0.9,14,1,true),new THREE.MeshStandardMaterial({color:0xa5775f,roughness:.8,side:THREE.DoubleSide})); arm.position.set(0,-0.43,-0.01); h.root.add(arm); } h.rig=rig(m); h.ready=true; ready=true; }); });
  const ang=(x,y)=>Math.atan2(-x,y);
  const Rz=new THREE.Quaternion(), Rx=new THREE.Quaternion(), ax=new THREE.Vector3(1,0,0), az=new THREE.Vector3(0,0,1);
  function pose(h,P){
    const r=h.rig, wx=P[0][0], wy=P[0][1];
    const vx=P[9][0]-wx, vy=P[9][1]-wy, d=Math.hypot(vx,vy)||1;
    const sc=d/MCP_LEN; // px per model unit
    const ux=P[17][0]-P[5][0], uy=P[17][1]-P[5][1];
    const mir=(vx*uy-vy*ux)<0; // left hand (or mirrored view)
    const th=ang(vx,-vy); // rotation about z so model +Y points along wrist->middle MCP (y flipped)
    h.root.position.set(wx,H-wy,0); h.root.rotation.set(0,0,th); h.root.scale.set((mir?-1:1)*sc,sc,sc);
    // local frame helper: vector in hand frame (middle MCP = +Y)
    const c=Math.cos(-th), s=Math.sin(-th);
    const loc=(a,bp)=>{ const dx=P[bp][0]-P[a][0], dy=-(P[bp][1]-P[a][1]); let lx=dx*c-dy*s, ly=dx*s+dy*c; if(mir)lx=-lx; return [lx,ly]; };
    // note: loc() uses rotated vectors relative to the already-rotated root, so angles are in hand frame
    const setZX=(bone,restKey,zang,xang)=>{ Rz.setFromAxisAngle(az,zang); Rx.setFromAxisAngle(ax,xang); Rz.multiply(Rx); bone.quaternion.slerp(Rz,0.5); };
    for(const key in FING){
      const [m,nm]=FING[key];
      const seg=[[m,m+1],[m+1,m+2],[m+2,m+3]];
      const names=[nm+'1',nm+'2',nm+'3'];
      const Ls=[r.len[nm+'2'],r.len[nm+'3'],r.len[nm+'Tip']];
      let prevPitch=0;
      for(let i=0;i<3;i++){
        const [a,bp]=seg[i]; const dx=P[bp][0]-P[a][0], dy=P[bp][1]-P[a][1];
        const l2=Math.hypot(dx,dy)/sc; const pitch=Math.acos(Math.min(1,l2/Ls[i]));
        let flex=Math.max(0,pitch-prevPitch); flex=Math.min(flex*1.15,1.9); prevPitch=Math.max(prevPitch,pitch);
        let z=0; if(i===0){ const v=loc(a,bp); z=ang(v[0],v[1])-r.rz[nm+'Metacarpal']; z=Math.max(-0.3,Math.min(0.3,z)); }
        setZX(r.b[names[i]],null,i===0?z:0,-flex);
      }
    }
    // thumb: planar chain
    const T=[[1,2],[2,3],[3,4]], tn=['Thumb1','Thumb2','Thumb3']; let prev=0;
    for(let i=0;i<3;i++){ const v=loc(T[i][0],T[i][1]); const a=ang(v[0],v[1]); let z=a-prev; if(i>0)z=Math.max(-1.4,Math.min(1.4,z)); prev=a; Rz.setFromAxisAngle(az,z); r.b[tn[i]].quaternion.slerp(Rz,0.5); }
    r.b.Thumb1.quaternion.premultiply(Rx.setFromAxisAngle(ax,0));
  }
  return {
    ready:()=>ready,
    update(list){ // list: array of landmark arrays (or null) for slot 0,1
      let any=false;
      hands.forEach((h,i)=>{ const P=list[i]; if(!h.ready)return; if(!P){h.root.visible=false;return;} h.root.visible=true; any=true; pose(h,P); });
      if(any)renderer.render(scene,cam); else renderer.clear();
    },
    clear(){ hands.forEach(h=>h.root.visible=false); renderer.clear(); }
  };
}
