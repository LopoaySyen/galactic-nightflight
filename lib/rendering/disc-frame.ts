import { addVector, crossProduct, dotProduct, normalizeVector, scaleVector, subtractVector, type Vector3 } from '../physics/vector.ts';
import { compactObjects, type CompactObject } from './compact-object-catalog.ts';
import { createCameraBasis } from './projection.ts';
import type { ViewCamera } from './contracts.ts';

// One fixed axis per system at the reference epoch. Inclinations are model
// choices (see black-hole-physics.md), not measurements of the exact spin.
// Moving the observer through the Galactic plane must not rotate the disc.
export interface DiscFrame { x:Vector3; y:Vector3; z:Vector3 }
const frames=new Map(compactObjects.map(object=>{
  const sight=normalizeVector(subtractVector(object.positionParsec,{x:-8277,y:0,z:0}));
  const towardsJet=object.id==='m87-star' ? sight : scaleVector(sight,-1);
  const inclination=object.id==='m87-star'?17:object.id==='cygnus-x1'?27.5:30;
  const angle=inclination*Math.PI/180;
  const north=normalizeVector(subtractVector({x:0,y:0,z:1},scaleVector(towardsJet,towardsJet.z)));
  const z=normalizeVector(addVector(scaleVector(towardsJet,Math.cos(angle)),scaleVector(north,Math.sin(angle))));
  const y=normalizeVector(crossProduct(z,{x:0,y:0,z:1}));
  return [object.id,{x:crossProduct(y,z),y,z}] as const;
}));
export function discFrame(object:CompactObject) {
  return frames.get(object.id)!;
}
export function toDisc(frame:DiscFrame,v:Vector3):Vector3 {
  return {x:dotProduct(v,frame.x),y:dotProduct(v,frame.y),z:dotProduct(v,frame.z)};
}
export function fromDisc(frame:DiscFrame,v:Vector3):Vector3 {
  return addVector(addVector(scaleVector(frame.x,v.x),scaleVector(frame.y,v.y)),scaleVector(frame.z,v.z));
}
// The look parameter of existing close-up links is in disc coordinates.
export function discCamera(object:CompactObject,camera:ViewCamera,toWorld:boolean):ViewCamera {
  const v=(toWorld?fromDisc:toDisc)(discFrame(object),createCameraBasis(camera).forward);
  return {azimuthDegrees:Math.atan2(v.y,v.x)*180/Math.PI,
    elevationDegrees:Math.atan2(v.z,Math.hypot(v.x,v.y))*180/Math.PI,
    horizontalFieldOfViewDegrees:camera.horizontalFieldOfViewDegrees};
}
