import type {ObservationMode, ProjectedPointSource, ViewCamera} from './contracts.ts';
import type {Vector3} from '../physics/vector.ts';
import type {PreparedGalaxyPointSource} from './galaxy-star-renderer.ts';
import {projectPreparedGalaxyPointSources} from './galaxy-star-renderer.ts';
import {createCameraBasis} from './projection.ts';
import {STAR_STRIDE, unpackStellarField} from './stellar-buffer.ts';
import type {SkyPointResult} from './sky-compute.worker.ts';
import {PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND} from '../physics/kinematics.ts';
import type {LensView} from '../physics/gravitational-lensing.ts';
import {altitudeFromSkyDirection, atmosphericExtinctionMagnitude, daylightVisibilityPenaltyMagnitude, type AtmospherePreset} from './planet-atmosphere.ts';

import { starName } from './star-identities.ts';
export { starName, commonStarNames } from './star-identities.ts';
export function observedStarMagnitude(source:ProjectedPointSource,zenith:Vector3,atmosphere:AtmospherePreset,mode:ObservationMode,sunAltitude:number):number {
  if(!source.skyDirection)return Infinity;
  return source.apparentVisualMagnitude+atmosphericExtinctionMagnitude(altitudeFromSkyDirection(source.skyDirection,zenith),atmosphere,mode)
    +daylightVisibilityPenaltyMagnitude(sunAltitude,atmosphere);
}
export const starMagnitudeLimit=(mode:ObservationMode)=>mode==='camera'?12.4:mode==='near-infrared'?12:mode==='dark-adapted'?7.1:6.2;

// Cull the packed positions before building any objects. This box encloses
// the pick circle, expressed in the camera basis at the current display time.
// Sources inside the lens influence cone still need exact image projection.
function packedCandidates(field:SkyPointResult,camera:ViewCamera,position:Vector3,time:number,
  width:number,height:number,x:number,y:number,radius:number,lens:LensView|null,includeModels:boolean) {
  const {vertices:v,gaiaRows,position:origin,timeYears:epoch}=field;
  const {forward,right,up}=createCameraBasis(camera);
  const scale=2*Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360)/width;
  const rx=(x-width/2)*scale,ry=(height/2-y)*scale,pad=radius*scale;
  const dt=(time-epoch)*PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND;
  const dx=origin.x-position.x,dy=origin.y-position.y,dz=origin.z-position.z;
  const visible = includeModels ? v : v.subarray(0,(gaiaRows?.length ?? 0)*STAR_STRIDE);
  return unpackStellarField(visible,origin,epoch,gaiaRows,j=>{
    const a=v[j]+dx+v[j+3]*dt,b=v[j+1]+dy+v[j+4]*dt,c=v[j+2]+dz+v[j+5]*dt;
    if (lens) {
      const d=lens.direction,along=a*d.x+b*d.y+c*d.z;
      if (lens.distance<1 || (along>0 && along*along*(1+400*lens.strength)>=a*a+b*b+c*c)) return true;
    }
    const z=forward.x*a+forward.y*b+forward.z*c;
    return z>0 && Math.abs(right.x*a+right.y*b+right.z*c-z*rx)<=z*pad &&
      Math.abs(up.x*a+up.y*b+up.z*c-z*ry)<=z*pad;
  });
}

/** Catalogue selection only by default. The sky can opt in to identifying
 * simulated points within a smaller radius, without giving them records. */
export function pickObservedStar(sources:readonly PreparedGalaxyPointSource[],camera:ViewCamera,position:Vector3,timeYears:number,
  width:number,height:number,x:number,y:number,radius:number,zenith:Vector3,atmosphere:AtmospherePreset,mode:ObservationMode,sunAltitude:number,lens:LensView|null=null,field?:SkyPointResult|null,modelRadius=0):ProjectedPointSource|null {
  const measured=sources.filter(source=>source.role==='observed-bright-star');
  const candidates=field && (field.gaiaRows || modelRadius>0)
    ? measured.concat(packedCandidates(field,camera,position,timeYears,width,height,x,y,radius,lens,modelRadius>0)) : measured;
  const projected=projectPreparedGalaxyPointSources(candidates,camera,width,height,position,timeYears,lens);
  let best:ProjectedPointSource|null=null,bestScore=Infinity;
  for(const source of projected){
    const distanceSquared=(source.canvasX-x)**2+(source.canvasY-y)**2;
    const pickRadius=source.role==='model-population-tracer'?modelRadius:radius;
    if(!Number.isFinite(distanceSquared)||distanceSquared>pickRadius*pickRadius)continue;
    const magnitude=observedStarMagnitude(source,zenith,atmosphere,mode,sunAltitude);
    if(!Number.isFinite(magnitude)||magnitude>starMagnitudeLimit(mode))continue;
    // Close, brighter stars win ties; a nearby faint source cannot steal a bright core.
    const score=distanceSquared+Math.max(0,magnitude+2)*2;
    if(score<bestScore){best=source;bestScore=score;}
  }
  return best;
}

export function drawObservedStarLabels(context:CanvasRenderingContext2D,sources:readonly ProjectedPointSource[],
  pixelRatio:number,width:number,height:number,zenith:Vector3,atmosphere:AtmospherePreset,mode:ObservationMode,sunAltitude:number,language:'zh'|'en'='zh'):void {
  const visible=sources.filter(source=>source.role==='observed-bright-star'&&source.displayName&&Number.isFinite(source.canvasX)&&Number.isFinite(source.canvasY))
    .map(source=>({source,magnitude:observedStarMagnitude(source,zenith,atmosphere,mode,sunAltitude)}))
    .filter(item=>Number.isFinite(item.magnitude)&&item.magnitude<=Math.min(item.source.id==='sun'?Infinity:5,starMagnitudeLimit(mode)))
    .sort((a,b)=>a.magnitude-b.magnitude);
  const occupied:Array<{x:number;y:number;width:number;height:number}>=[];
  context.save();
  try{
    context.globalCompositeOperation='source-over';context.globalAlpha=1;context.filter='none';
    context.font=`${14*pixelRatio}px system-ui, sans-serif`;context.textBaseline='middle';
    context.fillStyle='rgba(221,231,245,0.88)';context.shadowColor='#010309';context.shadowBlur=4*pixelRatio;
    for(const {source} of visible){
      if(occupied.length>=24)break;
      const label=starName(source.displayName,language,source.id);const textWidth=context.measureText(label).width;
      const x=Math.min(width-textWidth-8*pixelRatio,source.canvasX+10*pixelRatio),y=source.canvasY-12*pixelRatio;
      const box={x:x-4*pixelRatio,y:y-10*pixelRatio,width:textWidth+8*pixelRatio,height:22*pixelRatio};
      if(box.x<0||box.y<0||box.y+box.height>height||occupied.some(other=>box.x<other.x+other.width&&box.x+box.width>other.x&&box.y<other.y+other.height&&box.y+box.height>other.y))continue;
      context.fillText(label,x,y);occupied.push(box);
    }
  }finally{context.restore();}
}
