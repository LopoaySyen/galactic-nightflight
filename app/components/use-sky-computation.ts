"use client";
import { useEffect, useRef, useState } from "react";
import type { PointSourceSample, ObservationMode } from "@/lib/rendering/contracts";
import type { GalaxyColourGrade } from "@/lib/rendering/galaxy-radiance";
import type { Vector3 } from "@/lib/physics/vector";
import type { SkyComputeRequest, SkyComputeResult, SkyPointResult, SkyWorkerMessage } from "@/lib/rendering/sky-compute.worker";
import type { GalacticFieldCache } from "@/lib/rendering/galaxy-field-cache";

export function useSkyComputation(emitters: PointSourceSample[], position: Vector3,
  timeYears: number, mode: ObservationMode, grade: GalaxyColourGrade, moving: boolean,
  fieldCache:GalacticFieldCache|null=null,
  captureCoarseSky?:(request:SkyComputeRequest)=>Uint8ClampedArray|null,
  referenceSky = false, includeModel = true, gaia?: {buffer:ArrayBuffer; excluded:number[]}, scrubbing:SkyComputeRequest['scrubbing']=false, surveys?: Uint8Array | null,
  viewReady=true, lensBackground=false) {
  const [result, setResult] = useState<(SkyComputeResult & {lensBackground?:boolean}) | null>(null);
  const [points, setPoints] = useState<SkyPointResult | null>(null);
  const [state, setState] = useState<"updating" | "ready" | "failed">("updating");
  const pointsWorkerRef = useRef<Worker | null>(null);
  const radianceWorkerRef = useRef<Worker | null>(null);
  const fieldCacheRef=useRef(fieldCache);
  const referenceRef=useRef(referenceSky);
  const surveyRef=useRef(surveys);
  const settlingRef=useRef(false);
  const captureRef=useRef(captureCoarseSky);
  useEffect(()=>{captureRef.current=captureCoarseSky;},[captureCoarseSky]);
  const latestRef = useRef<SkyComputeRequest | null>(null);
  const sequenceRef = useRef(0);
  const versionRef = useRef(0);
  const pumpRef = useRef(() => {});

  useEffect(() => {
    // Separate queues: a large point catalogue must never delay the dust preview.
    const queues = (["points", "radiance"] as const).map(layer => ({layer,
      worker:new Worker(new URL("../../lib/rendering/sky-compute.worker.ts", import.meta.url),{type:"module"}),
      active:null as SkyComputeRequest|null, last:null as SkyComputeRequest|null, sentKey:"", ready:false, failed:false, cancelled:false, replay:false,
    }));
    pointsWorkerRef.current=queues[0].worker;
    radianceWorkerRef.current=queues[1].worker;
    const key=(request:SkyComputeRequest,layer:"points"|"radiance")=>
      layer==="radiance" && referenceRef.current ? [request.mode,request.grade,"solar"].join("|") :
      [request.position.x,request.position.y,request.position.z,request.mode,request.width,
        layer==="points"?request.timeYears:request.grade,layer==="points"?request.catalogueVersion:fieldCacheRef.current?1:0,
        layer==="points" && request.scrubbing,!!surveyRef.current].join("|");
    const report=()=>setState(queues.some(queue=>queue.failed)?"failed":queues.every(queue=>queue.ready)?"ready":"updating");
    pumpRef.current=()=>{
      const latest=latestRef.current;if(!latest)return;
      for(const queue of queues){
        if(queue.failed)continue;
        const sky = queue.layer === "radiance";
        const reference = sky && referenceRef.current;
        const waitingForStop = sky && !reference && !!fieldCacheRef.current && !latest.lensBackground && (latest.moving || settlingRef.current);
        if(queue.active){
          const previous=queue.active;
          const moved=Math.hypot(previous.position.x-latest.position.x,previous.position.y-latest.position.y,previous.position.z-latest.position.z);
          const stalePosition=fieldCacheRef.current?moved>1e-9:previous.width>=384&&moved>=5;
          if(queue.layer==="radiance" && !queue.cancelled &&
            (waitingForStop||stalePosition||previous.lensBackground!==latest.lensBackground||previous.mode!==latest.mode||previous.grade!==latest.grade)){
            queue.cancelled=true;queue.worker.postMessage({cancel:true});
          }
          continue;
        }
        const nextKey=key(latest,queue.layer);
        if (queue.sentKey===nextKey) { queue.ready=true; continue; }
        if (waitingForStop) { queue.ready=!!latest.moving; continue; }
        // During continuous motion WebGL advances positions from the last
        // prepared epoch. Refresh dust at the same travel/time thresholds
        // used by the point engine, then do one exact solve when stopped.
        const prior = queue.last;
        if (!sky && !queue.replay && latest.moving && prior && prior.lensBackground===latest.lensBackground && prior.scrubbing===latest.scrubbing && prior.mode===latest.mode && prior.catalogueVersion===latest.catalogueVersion &&
          Math.abs(prior.timeYears-latest.timeYears)<1000 &&
          Math.hypot(prior.position.x-latest.position.x, prior.position.y-latest.position.y, prior.position.z-latest.position.z)<1) {
          queue.ready=true;
          continue;
        }
        queue.sentKey=nextKey;queue.ready=false;queue.cancelled=false;
        const coarsePixels=sky&&!reference&&fieldCacheRef.current?captureRef.current?.(latest):null;
        if (coarsePixels && (surveyRef.current || latest.lensBackground)) {
          // The GPU just traced the full survey grid at the requested site
          // and cached a 1024 x 512 panorama. A second CPU pass would only
          // reintroduce small-scale model variations in the unsurveyed sky.
          // Keep the smaller readback for the separate lens and canvas paths.
          setResult({id:latest.id, position:latest.position, lensBackground:latest.lensBackground, mode:latest.mode, grade:latest.grade,
            width:latest.width, height:latest.width/2, pixels:coarsePixels});
          queue.ready = true;
          continue;
        }
        queue.active={...latest,layer:queue.layer,replay:queue.replay,coarsePixels:coarsePixels??undefined};
        if (reference) { queue.active.moving=false; queue.active.width=384; }
        queue.worker.postMessage(queue.active,coarsePixels?[coarsePixels.buffer]:[]);
      }
      report();
    };
    for(const queue of queues){
      queue.worker.onmessage=(event:MessageEvent<SkyWorkerMessage>)=>{
        const message=event.data;
        if(message.id!==queue.active?.id)return;
        const desired=latestRef.current;
        // Map previews render at their own position, even if the pointer has
        // moved on. A completed jump still requires the requested position.
        const dragSample=queue.layer==='points' && !!queue.active.scrubbing && queue.active.scrubbing===desired?.scrubbing;
        const lens=queue.active.lensBackground;
        const fresh='position' in message && !!desired && lens===desired.lensBackground &&
          (dragSample || Math.hypot(message.position.x-desired.position.x,message.position.y-desired.position.y,message.position.z-desired.position.z)<
            (queue.layer==='points' && desired.moving ? 50 : 5)) &&
          queue.active?.mode===desired.mode && (queue.layer==='points'?queue.active?.catalogueVersion===desired.catalogueVersion:queue.active?.grade===desired.grade);
        // A completed result discarded during navigation lives only in the
        // worker cache. If the user comes back, an ACK alone cannot display it.
        if(message.kind==="points" || message.kind==="radiance")queue.replay=!fresh;
        if(message.kind==="points"){if(fresh)setPoints(message);return;}
        if(message.kind==="preview"){
          if (fresh && !fieldCacheRef.current) setResult(previous => {
            if (!previous || previous.lensBackground!==lens || previous.mode!==message.mode || previous.grade!==message.grade ||
                previous.width <= message.width) return {...message,lensBackground:lens};
            const a=previous.position, b=message.position;
            // Keep a sharper frame only when it actually depicts this location.
            return Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z)<5 ? previous : {...message,lensBackground:lens};
          });
          return;
        }
        if(message.kind==="radiance"&&fresh)setResult({...message,lensBackground:lens});
        if(message.kind==="failed")queue.failed=true;
        const latest=latestRef.current;
        queue.ready=!!latest && queue.sentKey===key(latest,queue.layer) && message.kind!=="failed" && message.width>=latest.width;
        if(queue.layer==="points" && message.kind!=="failed")queue.last=queue.active;
        queue.active=null;
        if(!queue.ready)queue.sentKey="";
        report();pumpRef.current();
      };
      queue.worker.onerror=()=>{queue.failed=true;queue.active=null;report();};
    }
    return()=>{pumpRef.current=()=>{};for(const queue of queues)queue.worker.terminate();pointsWorkerRef.current=null;radianceWorkerRef.current=null;};
  }, []);

  useEffect(()=>{
    fieldCacheRef.current=fieldCache;
    if(fieldCache && !surveys && radianceWorkerRef.current){
      const fieldData=fieldCache.data.slice();
      radianceWorkerRef.current.postMessage({fieldData},[fieldData.buffer]);
    }
  },[fieldCache,surveys]);

  useEffect(()=>{
    surveyRef.current=surveys;
    if (!surveys) return;
    // Both workers own a local read-only copy. A new volume changes the
    // optical depth along existing rays even when the observer is at rest.
    pointsWorkerRef.current?.postMessage({surveyData:surveys});
    radianceWorkerRef.current?.postMessage({surveyData:surveys});
    versionRef.current++;
  },[surveys]);

  useEffect(()=>{
    if (!gaia) return;
    // Structured clone a single time. The main thread retains the compact
    // table for direct object lookups, even when offline.
    pointsWorkerRef.current?.postMessage({gaiaData:gaia.buffer,excluded:gaia.excluded});
    versionRef.current++;
  },[gaia]);

  useEffect(()=>{
    versionRef.current++;
    pointsWorkerRef.current?.postMessage({catalogue:emitters, includeModel});
  },[emitters,includeModel]);
  // Coalesce scrubbing into one high-resolution refinement after the last
  // change. No timer runs at rest or while the volume is being displayed live.
  useEffect(()=>{
    settlingRef.current = !!fieldCache && !moving && !referenceSky;
    if (!settlingRef.current) return;
    const timer=window.setTimeout(()=>{
      settlingRef.current=false;
      pumpRef.current();
    },220);
    return ()=>window.clearTimeout(timer);
  },[position.x,position.y,position.z,mode,grade,moving,fieldCache,referenceSky]);

  useEffect(()=>{
    if (!viewReady) return;
    referenceRef.current = referenceSky;
    latestRef.current={id:++sequenceRef.current,position,timeYears,mode,grade,
      // The lens samples a faint, low-frequency diffuse background. The
      // resolved stars and the ray map have independent pixel budgets.
      moving,scrubbing,lensBackground,width:lensBackground ? (fieldCache?256:96) : moving?128:384,
      catalogueVersion:versionRef.current};
    pumpRef.current();
  },[emitters,includeModel,gaia,position,timeYears,mode,grade,moving,fieldCache,referenceSky,scrubbing,surveys,viewReady,lensBackground]);
  const sameSky = !!result && !!result.lensBackground===lensBackground && (moving ||
    Math.hypot(result.position.x-position.x,result.position.y-position.y,result.position.z-position.z)<5);
  return {result:sameSky ? result : null,points,state};
}
