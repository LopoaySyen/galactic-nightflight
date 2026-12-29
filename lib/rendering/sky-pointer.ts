import { minFieldDegrees, maxFieldDegrees } from './projection.ts';
export interface SkyPointerInput {
  pointerId:number;pointerType:string;clientX:number;clientY:number;buttons:number;button?:number;isPrimary?:boolean;
}
export interface CompletedSkyGesture {pointerId:number;pointerType:string;x:number;y:number;dragged:boolean}

/** A press is only a possible click. Panning requires both a held primary
 * button and actual movement; finishing always clears state before any picking. */
export function createSkyPointerController(threshold=5) {
  let active: {id:number;type:string;x:number;y:number;startX:number;startY:number;dragged:boolean}|null=null;
  let second: {id:number;x:number;y:number} | null = null;
  return {
    get activePointerId(){return active?.id??null;},
    get secondPointerId(){return second?.id??null;},
    begin(event:SkyPointerInput,steering=false){
      if(active?.type==='touch' && event.pointerType==='touch' && event.pointerId!==active.id && !second){
        second={id:event.pointerId,x:event.clientX,y:event.clientY};
        active.dragged=true;
        return true;
      }
      // A first finger holding a thrust control leaves the steering finger
      // marked secondary even though it is the only touch on the sky.
      if((event.isPrimary===false&&!(steering&&event.pointerType==='touch')) ||
        (event.button!==undefined && event.button!==0))return false;
      active={id:event.pointerId,type:event.pointerType,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,dragged:false};
      return true;
    },
    move(event:SkyPointerInput){
      if(active && second && (event.pointerId===active.id || event.pointerId===second.id)){
        const before = Math.hypot(active.x-second.x,active.y-second.y);
        const finger = event.pointerId===active.id ? active : second;
        finger.x=event.clientX; finger.y=event.clientY;
        const after = Math.hypot(active.x-second.x,active.y-second.y);
        return { zoom:Math.max(12,before)/Math.max(12,after) };
      }
      if(!active||active.id!==event.pointerId)return null;
      if((event.buttons&1)===0){active=null;return null;}
      const wasDragging=active.dragged;
      const dragged=wasDragging||Math.hypot(event.clientX-active.startX,event.clientY-active.startY)>threshold;
      const deltaX=event.clientX-(wasDragging?active.x:active.startX),deltaY=event.clientY-(wasDragging?active.y:active.startY);
      active={...active,x:event.clientX,y:event.clientY,dragged};
      return dragged?{deltaX,deltaY,started:!wasDragging}:null;
    },
    end(event:Pick<SkyPointerInput,'pointerId'|'clientX'|'clientY'>):CompletedSkyGesture|null{
      if(active && second && (event.pointerId===active.id || event.pointerId===second.id)){
        if(event.pointerId===active.id)active={...active,...second};
        second=null;
        return null;
      }
      if(!active||active.id!==event.pointerId)return null;
      const previous=active;active=null;
      return {pointerId:previous.id,pointerType:previous.type,x:event.clientX,y:event.clientY,
        dragged:previous.dragged||Math.hypot(event.clientX-previous.startX,event.clientY-previous.startY)>threshold};
    },
    cancel(){active=null;second=null;},
  };
}

/** Scale the projected image, even when the field is very wide. */
export function zoomField(degrees: number, scale: number) {
  const field = Math.atan(Math.tan(degrees*Math.PI/360)*scale)*360/Math.PI;
  return Math.min(maxFieldDegrees,Math.max(minFieldDegrees,field));
}
