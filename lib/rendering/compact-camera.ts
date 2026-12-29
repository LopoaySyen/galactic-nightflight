import { minFieldDegrees, maxFieldDegrees } from './projection.ts';
import { SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS } from '../physics/gravitational-lensing.ts';
import type { CompactObject } from './compact-object-catalog.ts';
import type { ViewCamera } from './contracts.ts';
import { discCamera, discFrame, fromDisc } from './disc-frame.ts';

export const lensDistanceGM = 360;
export const sideTilt = 3;
export const overheadTilt = 84;
export type LensStyle = 'art' | 'total' | 'visible' | 'lens';

/** Keep the critical curve in frame on a wide display or a portrait screen.
 * Store the offset separately: the X-1 orbit is tiny in Galactic coordinates. */
export function compactCamera(object: CompactObject, tilt: number, aspect: number, fov?: number) {
  const distance = lensDistanceGM * SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS * object.massSolar / 2;
  const radians = tilt * Math.PI / 180;
  const offset = fromDisc(discFrame(object),{x:-distance*Math.cos(radians),y:0,z:distance*Math.sin(radians)});
  const p = object.positionParsec;
  const width = tilt > 45 ? 17.5 : 11.5;
  const horizontal = width * Math.max(.78, aspect / 1.58);
  return {
    offset,
    position: {x:p.x+offset.x,y:p.y+offset.y,z:p.z+offset.z},
    camera: discCamera(object,{azimuthDegrees:0,elevationDegrees:-tilt,horizontalFieldOfViewDegrees:fov ?? Math.min(38,horizontal)},true),
  };
}

export interface LensLink {
  id:string;
  tilt:number;
  style:LensStyle;
  spin:number;
  accretion:number;
  sky:number;
  grid?:boolean;
  camera?:ViewCamera;
  exposure?:number;
  year?:number;
}
export function lensLink(origin:string, settings:LensLink) {
  const u=new URL(origin), p=u.searchParams;
  p.set('lens',settings.id);
  p.set('tilt',String(settings.tilt)); p.set('spin',String(settings.spin)); p.set('style',settings.style);
  p.set('accretion',String(settings.accretion)); p.set('sky',String(settings.sky));
  if(settings.grid)p.set('lensGrid','1');
  if(settings.year!==undefined)p.set('lensYear',String(settings.year));
  const c=settings.camera;
  if(c)p.set('look',[c.azimuthDegrees,c.elevationDegrees,c.horizontalFieldOfViewDegrees].join(','));
  if(settings.exposure!==undefined)p.set('gain',String(settings.exposure));
  return u.href.replaceAll('%2C',',');
}
export function readLensLink(p:URLSearchParams,object:CompactObject):LensLink {
  const number=(key:string,min:number,max:number,fallback:number)=>{
    const v=p.get(key)?.trim(),n=Number(v);
    return v && n>=min && n<=max ? n : fallback;
  };
  const style=p.get('style'),look=p.get('look')?.split(',').map(Number);
  return {id:object.id,grid:p.get('lensGrid')==='1',tilt:number('tilt',1,89,sideTilt),spin:number('spin',-.95,.95,object.spin),
    style:style==='lens'||style==='total'||style==='visible'?style:'art',
    accretion:number('accretion',-6,-1,-2),sky:number('sky',-4,5,.4),
    exposure:p.has('gain')?number('gain',-40,20,0):undefined,
    year:p.has('lensYear')?number('lensYear',-1e6,1e6,0):undefined,
    camera:look?.length===3 && Math.abs(look[0])<=360 && Math.abs(look[1])<=90 && look[2]>=minFieldDegrees && look[2]<=maxFieldDegrees
      ? {azimuthDegrees:look[0],elevationDegrees:look[1],horizontalFieldOfViewDegrees:look[2]}:undefined};
}
