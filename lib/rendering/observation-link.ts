import { minFieldDegrees, maxFieldDegrees } from './projection.ts';
import type { Vector3 } from '../physics/vector.ts';
import type { ObservationMode, ViewCamera } from './contracts.ts';
import type { GalaxyColourGrade } from './galaxy-radiance.ts';
import type { AtmospherePreset } from './planet-atmosphere.ts';
import { FLIGHT_LIMIT_PC, type LocalOffset } from './space-flight.ts';
import { compactObjectAtTime, compactObjectsById } from './compact-object-catalog.ts';
import { addVector, subtractVector, vectorLength } from '../physics/vector.ts';

export type SkyView = {
  position: Vector3;
  local?:LocalOffset;
  camera: ViewCamera;
  year: number;
  epoch?: Vector3;
  velocity?: Vector3;
  mode: ObservationMode;
  grade: GalaxyColourGrade;
  atmosphere: AtmospherePreset;
  exposure: number;
  inclination: number;
  sunAltitude: number;
  sunAzimuth: number;
  model: boolean;
  galaxies: boolean;
  images: boolean;
  enlarge: boolean;
  grid: boolean;
  plane: boolean;
  labels: boolean;
  twinkle: boolean;
  locked: boolean;
  orbit: boolean;
};

const defaults = {
  mode: 'camera', grade: 'immersive', atmosphere: 'earth-clear',
  exposure: 0, inclination: 22, sunAltitude: -18, sunAzimuth: 240,
  model: true, galaxies: true, images: true, enlarge: false,
  grid: false, plane: false, labels: false, twinkle: true, locked: false, orbit: true,
} as const;
const vector = (p:Vector3) => [p.x,p.y,p.z].join(',');

// Copy only the public observing state. A shared view starts paused, without
// the sender's audio, searches, favourites, or any geographic coordinates.
export function observationLink(base:string, language:'zh'|'en', view:SkyView, atlasId?:string|null) {
  const url=new URL(base);
  url.search='';
  url.hash='';
  const params=url.searchParams;
  if(language==='en')params.set('lang','en');
  params.set('pos',vector(view.position));
  if(view.local){
    params.set('anchor',view.local.id);
    params.set('offset',vector(view.local.offset));
  }
  const camera=view.camera;
  params.set('view',[camera.azimuthDegrees,camera.elevationDegrees,camera.horizontalFieldOfViewDegrees].join(','));
  if(view.atmosphere==='space'&&camera.upDirection)params.set('up',vector(camera.upDirection));
  if(atlasId)params.set('atlas',atlasId);
  if(view.year!==0) {
    params.set('year',String(view.year));
    if(view.epoch)params.set('epoch',vector(view.epoch));
    if(view.velocity)params.set('velocity',vector(view.velocity));
  }
  for(const name of Object.keys(defaults) as Array<keyof typeof defaults>) {
    const value=view[name];
    if(value!==defaults[name])params.set(name,typeof value==='boolean'?String(Number(value)):String(value));
  }
  return url.href.replaceAll('%2C',',');
}

export function readObservationLink(params:URLSearchParams):SkyView|null {
  function triple(key:string,limit:number) {
    const parts=params.get(key)?.split(',');
    if(parts?.length!==3 || parts.some(value=>!value.trim()))return;
    const [x,y,z]=parts.map(Number);
    if(![x,y,z].every(value=>Number.isFinite(value) && Math.abs(value)<=limit))return;
    return {x,y,z};
  }
  const position=triple('pos',FLIGHT_LIMIT_PC);
  const angles=triple('view',360);
  if(!position || !angles || Math.abs(angles.y)>90 || angles.z<minFieldDegrees || angles.z>maxFieldDegrees)return null;
  const mode=params.get('mode');
  const atmosphere=params.get('atmosphere');
  const up=atmosphere==='space'?triple('up',1):undefined;
  const numeric=(name:string,low:number,high:number,fallback:number)=>{
    const value=params.get(name)?.trim();
    const n=Number(value);
    return value && n>=low && n<=high ? n : fallback;
  };
  const year=numeric('year',-1_000_000,1_000_000,0);
  const anchor=compactObjectsById.get(params.get('anchor')??'');
  const offset=triple('offset',1);
  const local=anchor && offset && vectorLength(subtractVector(position,
    addVector(compactObjectAtTime(anchor,year).positionParsec,offset)))<1e-8 ? {id:anchor.id,offset} : undefined;
  return {
    ...(local?{local}:{}),
    position, year, epoch:year?triple('epoch',FLIGHT_LIMIT_PC):undefined, velocity:year?triple('velocity',1000):undefined,
    camera:{azimuthDegrees:angles.x,elevationDegrees:angles.y,horizontalFieldOfViewDegrees:angles.z,
      ...(up?{upDirection:up}:{})},
    mode:mode==='naked-eye'||mode==='dark-adapted'||mode==='near-infrared'?mode:defaults.mode,
    grade:params.get('grade')==='observational'?'observational':defaults.grade,
    atmosphere:atmosphere==='space'||atmosphere==='earth-hazy'?atmosphere:defaults.atmosphere,
    exposure:numeric('exposure',-2,3,defaults.exposure),
    inclination:numeric('inclination',-75,75,defaults.inclination),
    sunAltitude:numeric('sunAltitude',-24,60,defaults.sunAltitude),
    sunAzimuth:numeric('sunAzimuth',0,360,defaults.sunAzimuth),
    model:params.get('model')!=='0', galaxies:params.get('galaxies')!=='0',
    images:params.get('images')!=='0', enlarge:params.get('enlarge')==='1',
    grid:params.get('grid')==='1', plane:params.get('plane')==='1',
    labels:params.get('labels')==='1', twinkle:params.get('twinkle')!=='0',
    locked:params.get('locked')==='1', orbit:params.get('orbit')!=='0',
  };
}
