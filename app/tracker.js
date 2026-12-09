// Hand tracking worker (classic worker, uses dynamic import for the ES bundle)
let lm=null, vision=null;
onmessage=async e=>{
  const m=e.data;
  try{
    if(m.type==='init'){
      vision=await import(m.base+'/lib/vision_bundle.mjs');
      const fs=await vision.FilesetResolver.forVisionTasks(m.base+'/lib/wasm');
      lm=await vision.HandLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:m.base+'/models/hand_landmarker.task',delegate:'CPU'},runningMode:'VIDEO',numHands:m.hands,minHandDetectionConfidence:0.5,minHandPresenceConfidence:0.5,minTrackingConfidence:0.5});
      postMessage({type:'ready'});
    } else if(m.type==='hands'){ await lm.setOptions({numHands:m.n}); }
    else if(m.type==='frame'){
      const t0=performance.now(); let r=null;
      try{ r=lm.detectForVideo(m.bmp,m.t); }catch(err){}
      m.bmp.close();
      postMessage({type:'res',t:m.t,ms:performance.now()-t0,hands:(r&&r.landmarks||[]).map(h=>h.map(p=>[p.x,p.y])),world:(r&&r.worldLandmarks||[]).map(h=>h.map(p=>[p.x,p.y,p.z])),hand:(r&&r.handedness||[]).map(h=>h&&h[0]?h[0].categoryName:'')});
    }
  }catch(err){ postMessage({type:'error',msg:String(err&&err.message||err)}); }
};
