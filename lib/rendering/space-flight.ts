import { addVector, dotProduct, normalizeVector, scaleVector, subtractVector, vectorLength, type Vector3 } from '../physics/vector.ts';
import { SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS } from '../physics/gravitational-lensing.ts';
import { KERR_OUTER_DISC } from '../physics/kerr.ts';
import { pointSourcePositionAtTime } from '../physics/kinematics.ts';
import type { PointSourceSample, ViewCamera } from './contracts.ts';
import { createCameraBasis } from './projection.ts';
import { sunStar } from './solar-star.ts';
import { stellarSurfaces } from './stellar-surfaces.ts';
import { deepSkyTargets } from './sky-object-catalog.ts';
import type { CompactObject } from './compact-object-catalog.ts';

export const FLIGHT_LIMIT_PC = 25_000_000;
export const AU_PER_PC = 648000 / Math.PI;
export const SOLAR_RADIUS_PC = 695700 / 149597870.7 / AU_PER_PC;
export const FLIGHT_RATES = [.0625, .25, 1, 2, 4, 10] as const;
export const FLIGHT_KEYS = ['w','s','a','d','q','e'] as const;
export type FlightKey = typeof FLIGHT_KEYS[number];
export type RouteKind = 'approach' | 'pass';
export type LocalOffset = { id:string; offset:Vector3 };
export interface FlightPoint { position:Vector3; local?:LocalOffset }
export interface Destination {
  id:string; name:string; nameEn:string; centre:Vector3;
  kind:'compact'|'deep'|'star';
  temperature?:number;
  // Natural length for guidance: GM/c², a solar radius, or the image half-span.
  unit:number;
  stop:number;
  floor:number;
}

const imageTargets = deepSkyTargets.flatMap<Destination>(target=>{
  const image=target.image;
  // A lensed image at cosmological redshift has no single local 3-D position.
  if(!image || image.redshift) return [];
  const unit=Math.max(image.majorPhysicalDiameterParsec,image.minorPhysicalDiameterParsec)/2;
  return [{id:target.id,name:target.name,nameEn:target.nameEn??target.aliases.at(-1)??target.name,
    centre:target.positionParsec,kind:'deep',unit,stop:unit*2.1,floor:0}];
});

export function flightDestinations(objects:readonly CompactObject[],year:number,stars?:ReadonlyMap<string,PointSourceSample>):Destination[] {
  const surfaces=stellarSurfaces.flatMap<Destination>(profile=>{
    const star=stars?.get(profile.id);
    if(!star)return [];
    const unit=SOLAR_RADIUS_PC*profile.radius;
    return [{id:profile.id,name:profile.name,nameEn:profile.nameEn,kind:'star',
      centre:pointSourcePositionAtTime(star,year),unit,stop:unit*8,floor:unit*1.1,temperature:star.effectiveTemperatureKelvin}];
  });
  return [...objects.map<Destination>(o=>{
    const unit=SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS*o.massSolar/2;
    return {id:o.id,name:o.name,nameEn:o.nameEn,centre:o.positionParsec,kind:'compact',unit,
      stop:260*unit,floor:(KERR_OUTER_DISC+10)*unit};
  }), ...imageTargets,...surfaces,{id:'sun',name:'太阳',nameEn:'Sun',kind:'star',centre:pointSourcePositionAtTime(sunStar,year),
    unit:SOLAR_RADIUS_PC,stop:SOLAR_RADIUS_PC*8,floor:SOLAR_RADIUS_PC*1.1,temperature:sunStar.effectiveTemperatureKelvin}];
}

export function relativeTo(point:FlightPoint,target:Destination) {
  return point.local?.id===target.id ? point.local.offset : subtractVector(point.position,target.centre);
}

// At X-1 one gravitational radius is of order one ULP in Galactocentric X.
// Keep integrating in the neighbourhood frame, also across pause and reload.
function fromOffset(target:Destination,offset:Vector3):FlightPoint {
  const position=addVector(target.centre,offset);
  return target.kind==='compact' && vectorLength(offset)<1
    ? {position,local:{id:target.id,offset}} : {position};
}

// A map pin can lie right at a black hole, where the external observer
// model has no valid frame. Move to the inner limit on the same radial line.
export function flightStart(point:FlightPoint,camera:ViewCamera,targets:Destination[]):FlightPoint {
  for(const target of targets){
    if(target.kind!=='compact')continue;
    const delta=relativeTo(point,target);
    const distance=vectorLength(delta);
    if(distance>=target.floor)continue;
    const normal=distance?normalizeVector(delta):scaleVector(createCameraBasis(camera).forward,-1);
    return fromOffset(target,scaleVector(normal,target.floor));
  }
  return point;
}
export function sightDirection(camera:ViewCamera,held:ReadonlySet<string>):Vector3|null {
  const basis=createCameraBasis(camera);
  const axis=(pos:FlightKey,neg:FlightKey)=>Number(held.has(pos))-Number(held.has(neg));
  const vector=addVector(scaleVector(basis.forward,axis('w','s')),
    addVector(scaleVector(basis.right,axis('d','a')),scaleVector(basis.up,axis('e','q'))));
  return vectorLength(vector)>1e-10 ? normalizeVector(vector) : null;
}
export function aimCamera(offset:Vector3,field:number):ViewCamera {
  return {azimuthDegrees:Math.atan2(-offset.y,-offset.x)*180/Math.PI,
    elevationDegrees:Math.atan2(-offset.z,Math.hypot(offset.x,offset.y))*180/Math.PI,
    horizontalFieldOfViewDegrees:field};
}

// Parallel transport the screen vertical as the line of sight turns. Keeping
// Galactic north at the top throughout an orbit flips the image at the poles.
export function trackCamera(offset:Vector3,previous:ViewCamera):ViewCamera {
  const next=aimCamera(offset,previous.horizontalFieldOfViewDegrees);
  const {forward,up}=createCameraBasis(previous);
  const aim=createCameraBasis(next).forward;
  const denom=1+dotProduct(forward,aim);
  if(denom<1e-9)return next;
  const upDirection=normalizeVector(subtractVector(up,scaleVector(addVector(forward,aim),dotProduct(up,aim)/denom)));
  return {...next,upDirection};
}

export function panSpaceCamera(camera:ViewCamera,dx:number,dy:number) {
  const {forward,right,up}=createCameraBasis(camera);
  const a=dx*Math.PI/180,b=dy*Math.PI/180;
  const turned=subtractVector(scaleVector(forward,Math.cos(a)),scaleVector(right,Math.sin(a)));
  const aim=addVector(scaleVector(turned,Math.cos(b)),scaleVector(up,Math.sin(b)));
  const upDirection=subtractVector(scaleVector(up,Math.cos(b)),scaleVector(turned,Math.sin(b)));
  return {...aimCamera(scaleVector(aim,-1),camera.horizontalFieldOfViewDegrees),upDirection};
}

export function nearestDestination(point:FlightPoint,destinations:Destination[]) {
  let nearest:Destination|undefined,distance=Infinity;
  for(const target of destinations) {
    const d=vectorLength(relativeTo(point,target));
    if(d<distance){nearest=target;distance=d;}
  }
  return {target:nearest,distance};
}

// Optional focus lock: on lateral input follow a great circle through the
// current tangent direction, without the outward drift of repeated line steps.
export function strafeAround(point:FlightPoint,direction:Vector3,target:Destination,rate:number,seconds:number){
  const offset=relativeTo(point,target),radius=vectorLength(offset);
  if(!radius)return;
  const normal=scaleVector(offset,1/radius);
  const tangent=subtractVector(direction,scaleVector(normal,dotProduct(normal,direction)));
  if(vectorLength(tangent)<1e-8)return;
  const speed=Math.min(manualPace(point,[target],rate),radius*.82*rate);
  const angle=speed*seconds/radius;
  const next=addVector(scaleVector(offset,Math.cos(angle)),scaleVector(normalizeVector(tangent),radius*Math.sin(angle)));
  const result=fromOffset(target,next);
  if(vectorLength(result.position)>FLIGHT_LIMIT_PC)return {point,blocked:true,speed:0};
  return {point:result,blocked:false,speed};
}

// Navigation speed is per real second. Simulation time stays paused. A short
// bounded step cannot leap across an unresolved compact object's neighbourhood.
export function manualPace(point:FlightPoint,targets:Destination[],rate:number) {
  const radius=vectorLength(point.position);
  let speed=Math.max(1200,(radius-15000)*.65);
  for(const target of targets) {
    const d=vectorLength(relativeTo(point,target));
    // The initial solar reference is the *centre* of the Sun, with no bearing.
    if(d===0 && target.floor)continue;
    const scale=target.kind==='deep'?Math.max(d*2,target.unit*.6):d;
    speed=Math.min(speed,scale*1.15);
  }
  return speed*rate;
}
export function advanceFlight(origin:FlightPoint,direction:Vector3,targets:Destination[],rate:number,seconds:number) {
  let point=origin,blocked=false;
  let travelled=0;
  // Subdivide for the accelerated settings and keep the same bearing throughout.
  const steps=Math.max(1,Math.ceil(seconds*rate/.025));
  for(let i=0;i<steps;i++){
    let step=manualPace(point,targets,rate)*seconds/steps;
    let local:Destination|undefined;
    for(const target of targets){
      if(!target.floor)continue;
      const offset=relativeTo(point,target),distance=vectorLength(offset);
      if(target.kind==='compact' && distance<1+step)local=target;
      const inward=-dotProduct(offset,direction);
      if(inward<=0 || distance>step+target.floor)continue;
      const impact2=Math.max(0,distance*distance-inward*inward);
      if(impact2<target.floor**2){
        const allowed=Math.max(0,inward-Math.sqrt(target.floor**2-impact2));
        if(allowed<step){step=allowed;blocked=true;}
      }
    }
    const delta=scaleVector(direction,step);
    const next=local ? fromOffset(local,addVector(relativeTo(point,local),delta))
      : {position:addVector(point.position,delta)};
    if(vectorLength(next.position)>FLIGHT_LIMIT_PC){
      const parallel=dotProduct(point.position,direction);
      const limit=-parallel+Math.sqrt(Math.max(0,parallel**2+FLIGHT_LIMIT_PC**2-dotProduct(point.position,point.position)));
      point={position:addVector(point.position,scaleVector(direction,limit))};
      travelled+=limit;
      blocked=true;break;
    }
    point=next;
    travelled+=step;
    if(blocked)break;
  }
  return {point,blocked,speed:seconds>0?travelled/seconds:0};
}

// A straight flyby with non-zero impact parameter b. Parameterising the
// along-track coordinate as b sinh(u) gives a bounded angular rate at periapsis.
// Evaluating from the closest point avoids subtracting two kiloparsec vectors.
export interface FlightRoute {
  kind:RouteKind; target:Destination; closest:Vector3; axis:Vector3;
  scale:number; start:number; end:number; current:number; field:number; initialField:number;
  attitude:ViewCamera;
}
export function planRoute(point:FlightPoint,camera:ViewCamera,target:Destination,kind:RouteKind,aspect:number):FlightRoute {
  const delta=relativeTo(point,target),distance=vectorLength(delta);
  const normal=distance>0?normalizeVector(delta):scaleVector(createCameraBasis(camera).forward,-1);
  const size=target.kind==='compact'?70*target.unit:target.unit;
  const fit=size*Math.max(1,aspect)/target.stop;
  const initial=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
  const aperture=distance>target.stop?Math.min(fit*1.28,Math.max(fit,.92*initial*distance/target.stop)):fit*1.28;
  const field=Math.min(100,360/Math.PI*Math.atan(aperture));
  const common={target,initialField:camera.horizontalFieldOfViewDegrees,field,
    attitude:trackCamera(normal,camera)};
  if(kind==='approach' || distance<=target.floor*1.001){
    const start=Math.log(Math.max(distance,target.floor,target.unit*.04)/target.stop);
    return {...common,kind:'approach',closest:{x:0,y:0,z:0},axis:normal,scale:target.stop,start,current:start,end:0};
  }
  const basis=createCameraBasis(common.attitude);
  const side=normalizeVector(addVector(basis.right,scaleVector(basis.up,.32)));
  const b=Math.min(distance,Math.max(target.floor*1.1,Math.min(distance*.73,target.stop*.69)));
  const sin=b/distance,cos=Math.sqrt(Math.max(0,1-sin*sin));
  const closest=scaleVector(addVector(scaleVector(normal,sin),scaleVector(side,cos)),b);
  const axis=addVector(scaleVector(normal,-cos),scaleVector(side,sin));
  const start=-Math.acosh(distance/b);
  return {...common,kind,axis,closest,scale:b,start,current:start,end:Math.acosh(20*target.stop/b)};
}

export function followRoute(route:FlightRoute,seconds:number) {
  const {target,scale,start,end,kind}=route;
  const travel=Math.abs(end-route.current);
  const distance=scale*(kind==='pass'?Math.cosh(route.current):Math.exp(route.current));
  // Limit the opening traverse through the Milky Way. The stellar field is
  // sampled in overlapping local cells; the relative pace takes over as the
  // target fills the view. Extragalactic trips have their own length scale.
  const previousAlong=scale*(kind==='pass'?Math.sinh(route.current):Math.exp(route.current));
  const previous=addVector(addVector(target.centre,route.closest),scaleVector(route.axis,previousAlong));
  const cruise=Math.max(1450,(vectorLength(previous)-9000)*1.4);
  const rate=Math.min(cruise/distance,.48+1.58*Math.min(1,Math.abs(route.current)/5));
  const current=route.current+Math.sign(end-route.current)*Math.min(travel,seconds*rate);
  const along=scale*(kind==='pass'?Math.sinh(current):Math.exp(current));
  const offset=addVector(route.closest,scaleVector(route.axis,along));
  const point=fromOffset(target,offset);
  // A telescope may already tightly frame the destination. Open the field
  // as distance decreases. Keep the whole object in frame if the telescope
  // had previously cropped it.
  const initial=Math.tan(route.initialField*Math.PI/360);
  const aperture=Math.log(Math.tan(route.field*Math.PI/360)/initial);
  const span=kind==='pass'?Math.log(Math.cosh(start)):start;
  const covered=kind==='pass'?span-Math.log(Math.cosh(Math.min(0,current))):start-current;
  const progress=span>1e-8 && aperture>0
    ? Math.min(1,covered/Math.min(span,Math.max(2.5,aperture*1.4)))
    : start===end ? 1 : Math.min(1,Math.abs(current-start)/Math.min(2.5,Math.abs(end-start)));
  const field=360/Math.PI*Math.atan(initial*Math.exp(aperture*progress));
  const speed=Math.abs(along-previousAlong)/Math.max(seconds,1e-8);
  const attitude={...(kind==='pass'?trackCamera(offset,route.attitude):route.attitude),horizontalFieldOfViewDegrees:field};
  return {point,camera:attitude,speed,route:Math.abs(end-current)<1e-9?null:{...route,current,attitude}};
}

export function relativePositionLabel(point:FlightPoint,body:Destination) {
  const v=relativeTo(point,body);
  const unit=body.kind==='deep'?1:body.unit;
  const suffix=body.kind==='deep'?'pc':body.kind==='compact'?'rɡ':'R★';
  const coordinates=[v.x,v.y,v.z].map(n=>Number((n/unit).toFixed(1)));
  return coordinates.join(' / ')+' '+suffix;
}

export function distanceLabel(pc:number) {
  const format=(value:number)=>Number(value.toPrecision(3)).toString();
  if(pc>=1e6)return format(pc/1e6)+' Mpc';
  if(pc>=1000)return format(pc/1000)+' kpc';
  if(pc>=.01)return format(pc)+' pc';
  const au=pc*AU_PER_PC;
  return au>=.001?format(au)+' AU':format(au*149597870.7)+' km';
}
