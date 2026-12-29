import { installDustSurveys } from './dust-surveys.ts';
import type { PointSourceSample, ObservationMode } from "./contracts.ts";
import type { Vector3 } from "../physics/vector.ts";
import { galaxyPixelWriter, renderGalaxyAllSkyRadiancePixels, sampleGalacticDustDensity, type GalaxyColourGrade, type GalacticFieldSampler } from "./galaxy-radiance.ts";
import { createGalacticFieldCache, type GalacticFieldCache } from "./galaxy-field-cache.ts";
import type { PreparedGalaxyPointSource } from "./galaxy-star-renderer.ts";
import type { PreparedExtragalacticSource } from "./extragalactic-catalog.ts";
import { StellarEngine } from './stellar-engine.ts';
import { atSolarOrigin } from './stellar-buffer.ts';
import { SOLAR_BANDS_PATH, decodeSolarBands, renderSolarPixels, SOLAR_WIDTH, SOLAR_HEIGHT } from './solar-radiance.ts';
import { loadSkyBinary } from './sky-assets.ts';

export interface SkyComputeRequest {
  id: number;
  position: Vector3;
  timeYears: number;
  mode: ObservationMode;
  grade: GalaxyColourGrade;
  width: number;
  catalogueVersion: number;
  layer?: "points" | "radiance";
  moving?: boolean;
  scrubbing?: boolean|'flight';
  lensBackground?: boolean;
  replay?: boolean;
  coarsePixels?: Uint8ClampedArray;
}
export interface SkyComputeResult {
  id: number;
  position: Vector3;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  solar?: boolean;
  mode: ObservationMode;
  grade: GalaxyColourGrade;
  coarsePixels?: Uint8ClampedArray;
}
export interface SkyPointResult {
  id: number;
  position: Vector3;
  timeYears: number;
  vertices: Float32Array<ArrayBuffer>;
  includeModel: boolean;
  infrared: boolean;
  partial?: boolean;
  /** One-based Gaia rows for the leading measured vertices. */
  gaiaRows?: Uint32Array<ArrayBuffer>;
  sources: PreparedGalaxyPointSource[];
  galaxies: PreparedExtragalacticSource[];
}
export type SkyWorkerMessage = ({kind:"points"} & SkyPointResult) | ({kind:"radiance"|"preview"} & SkyComputeResult) | {kind:"ack";id:number;width:number} | {kind:"failed";id:number};

const stellar = new StellarEngine();
let solarBands: Promise<Uint16Array | null> | undefined;
let radianceKey = "";
let radiancePixels:Uint8ClampedArray = new Uint8ClampedArray(0);
let radiancePosition:Vector3 | null = null;
let cachedWidth=0;
let coarsePixels:Uint8ClampedArray|undefined;
let fieldCache:GalacticFieldCache|null=null;
// All visible modes integrate identical physical bands. Keep one completed
// solution at full precision so changing instrument response is just a pass
// over the pixels. The infrared absorption law needs its own integration.
let visibleLight:{position:Vector3; width:number; bands:Float64Array; coarse?:Float64Array}|undefined;
function recolour(bands:Float64Array,mode:ObservationMode,grade:GalaxyColourGrade) {
  const pixels=new Uint8ClampedArray(bands.length/3*4);
  const write=galaxyPixelWriter(pixels,mode,grade);
  for(let i=0,j=0;i<bands.length;i+=3,j+=4)write(j,{red:bands[i],green:bands[i+1],blue:bands[i+2]});
  return pixels;
}

// Whole refined views complement the reusable volume. Revisiting a stop is free.
const recentFrames=new Map<string,SkyComputeResult>();
const frameKey=(request:SkyComputeRequest)=>[request.position.x,request.position.y,request.position.z,request.mode,request.grade].join("|");
function deliver(result:SkyComputeResult,id:number){
  const pixels=result.pixels.slice(),coarse=result.coarsePixels?.slice();
  const transfer=[pixels.buffer,...(coarse?[coarse.buffer]:[])];
  self.postMessage({...result,id,kind:"radiance",pixels,coarsePixels:coarse} satisfies SkyWorkerMessage,{transfer});
}
const separation = (a:Vector3|null,b:Vector3) => a ? Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z) : Infinity;

let radianceGeneration = 0;
self.onmessage = (event: MessageEvent<{ catalogue: PointSourceSample[]; includeModel?: boolean } | {fieldData:Uint8Array} | {surveyData:Uint8Array} | {gaiaData:ArrayBuffer;excluded:number[]} | {cancel:true} | SkyComputeRequest>) => {
  if ("fieldData" in event.data || "surveyData" in event.data) {
    if ("fieldData" in event.data) fieldCache=createGalacticFieldCache(event.data.fieldData);
    else installDustSurveys(event.data.surveyData);
    radianceGeneration++;radianceKey="";recentFrames.clear();visibleLight=undefined;return;
  }
  if ("gaiaData" in event.data) {
    stellar.setGaia(event.data.gaiaData, event.data.excluded);
    return;
  }
  if ("catalogue" in event.data) {
    stellar.setCatalogue(event.data.catalogue,!!event.data.includeModel);
    return;
  }
  if ("cancel" in event.data) { radianceGeneration++; return; }
  const request = event.data;
  void compute(request).catch(() => self.postMessage({kind:"failed",id:request.id} satisfies SkyWorkerMessage));
};

function deliverStars(prepared: SkyPointResult) {
  const transfer=[prepared.vertices.buffer];
  if (prepared.gaiaRows) transfer.push(prepared.gaiaRows.buffer);
  self.postMessage({kind:'points', ...prepared} satisfies SkyWorkerMessage,{transfer});
}

async function compute(request: SkyComputeRequest) {
  const { position, mode, grade, width } = request;
  const height = width / 2;
  if (request.layer !== 'radiance') {
    const prepared = await stellar.prepare(request,request.layer==='points' ? deliverStars : undefined);
    if (prepared) deliverStars(prepared);
  }
  if(request.layer === "points") {
    self.postMessage({kind:"ack",id:request.id,width} satisfies SkyWorkerMessage);
    return;
  }
  // The optical field is time independent. At the exact solar origin the
  // pre-integrated rays replace both the moving volume and its refinement.
  // If the asset is unavailable, the analytic integrator below is authoritative.
  if (request.layer === 'radiance' && !request.moving && width >= 384 && atSolarOrigin(position) && mode !== 'near-infrared') {
    const generation = ++radianceGeneration;
    solarBands ??= loadSkyBinary(SOLAR_BANDS_PATH).then(decodeSolarBands).catch(()=>null);
    const bands = await solarBands;
    if (generation !== radianceGeneration) {
      self.postMessage({kind:'ack',id:request.id,width:0} satisfies SkyWorkerMessage);
      return;
    }
    if (bands) {
      const pixels = renderSolarPixels(bands, mode, grade);
      radianceKey = '';
      self.postMessage({kind:'radiance',id:request.id,position,mode,grade,width:SOLAR_WIDTH,height:SOLAR_HEIGHT,pixels,solar:true} satisfies SkyWorkerMessage,{transfer:[pixels.buffer]});
      return;
    }
  }
  const saved=recentFrames.get(frameKey(request));
  if(saved&&saved.width>=width&&(request.replay||separation(radiancePosition,position)>1e-9||radianceKey!==[mode,grade].join("|"))){
    recentFrames.delete(frameKey(request));recentFrames.set(frameKey(request),saved);
    radiancePosition=saved.position;radianceKey=[mode,grade].join("|");cachedWidth=saved.width;
    radiancePixels=saved.pixels;coarsePixels=saved.coarsePixels;
    deliver(saved,request.id);return;
  }
  const nextRadianceKey=[mode,grade].join("|");
  const radianceDistance=separation(radiancePosition,position);
  if(request.replay || nextRadianceKey!==radianceKey || cachedWidth<width || radianceDistance>=5 || (width>=384 && radianceDistance>1e-9)) {
    const generation=++radianceGeneration;
    const visible=mode!=='near-infrared' && !request.moving;
    const supplied=request.coarsePixels?.length===width*height*4?request.coarsePixels:undefined;
    const stored=visible && visibleLight?.width===width && separation(visibleLight.position,position)<1e-9 ? visibleLight : undefined;
    if(stored && (!fieldCache || supplied || stored.coarse)) {
      radiancePixels=recolour(stored.bands,mode,grade);
      coarsePixels=supplied ?? (stored.coarse?recolour(stored.coarse,mode,grade):undefined);
    } else {
      // Independent background work can show a quick sky before the point catalogue
      // finishes. Yield between strips so an obsolete refinement can be cancelled.
      const levels = fieldCache || request.lensBackground ? [width] : request.layer === "radiance" && width > 128 ? [64, 128, width]
        : request.layer === "radiance" && width > 64 ? [64, width] : [width];
      const cachedSampler=fieldCache?.sample;
      // Retain the precomputed smooth stellar components, but restore the complete
      // 3-D cloud model at rest. The compact nucleus remains analytic in both paths.
      const detailedSampler:GalacticFieldSampler|undefined=fieldCache?(position, segment)=>{
        const field=fieldCache!.sampleStellar(position);
        field.dustRelativeDensity=sampleGalacticDustDensity(position, segment);return field;
      }:undefined;
      for (const level of levels) {
        if(level < width && nextRadianceKey===radianceKey && radianceDistance<5 && cachedWidth>=level) continue;
        const pixels=new Uint8ClampedArray(level*level/2*4);
        const suppliedCoarse=level===width?supplied:undefined;
        const coarse=suppliedCoarse??(cachedSampler?new Uint8ClampedArray(pixels.length):undefined);
        const bands=visible && level===width ? new Float64Array(width*height*3) : undefined;
        const baseline=bands && coarse && !suppliedCoarse ? new Float64Array(bands.length) : undefined;
        for(let row=0;row<level/2;row+=4) {
          if(generation!==radianceGeneration) {
            self.postMessage({kind:"ack",id:request.id,width:0} satisfies SkyWorkerMessage); return;
          }
          const end=Math.min(row+4,level/2);
          if(coarse&&!suppliedCoarse)renderGalaxyAllSkyRadiancePixels(position,mode,level,level/2,grade,{start:row,end,pixels:coarse,bands:baseline},cachedSampler);
          renderGalaxyAllSkyRadiancePixels(position,mode,level,level/2,grade,{start:row,end,pixels,bands},detailedSampler);
          await new Promise(resolve=>setTimeout(resolve,0));
        }
        if(generation!==radianceGeneration){self.postMessage({kind:"ack",id:request.id,width:0} satisfies SkyWorkerMessage);return;}
        if(level < width) {
          self.postMessage({kind:"preview",id:request.id,position,mode,grade,width:level,height:level/2,pixels} satisfies SkyWorkerMessage,{transfer:[pixels.buffer]});
        } else {
          radiancePixels=pixels;
          coarsePixels=coarse;
          if(bands)visibleLight={position,width,bands,coarse:baseline};
        }
      }
    }
    radiancePosition=position; radianceKey=nextRadianceKey; cachedWidth=width;
  } else {
    self.postMessage({kind:"ack",id:request.id,width:cachedWidth} satisfies SkyWorkerMessage);
    return;
  }
  // Keep one worker-side cached copy; transfer a separate buffer to the UI.
  const result:SkyComputeResult={id:request.id,position:radiancePosition??position,mode,grade,width,height,pixels:radiancePixels,coarsePixels};
  recentFrames.set(frameKey(request),result);
  while(recentFrames.size>6)recentFrames.delete(recentFrames.keys().next().value!);
  deliver(result,request.id);
}
