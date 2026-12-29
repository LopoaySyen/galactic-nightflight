import type { CompactRenderer } from './compact-object-gpu.ts';
import type { KerrImage, KerrPixels } from './kerr-raster.ts';
import type { SoftwareRequest } from './kerr.worker.ts';
import { SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS } from '../physics/gravitational-lensing.ts';
import { createCameraBasis } from './projection.ts';
import type { Vector3 } from '../physics/vector.ts';
import { discFrame, toDisc } from './disc-frame.ts';

export type SoftwareStatus='tracing'|'ready'|'failed';

/** For devices without float render targets. The worker returns the same
 * disc crossings and escape directions, with a static display pass. */
export function createSoftwareLens(canvas:HTMLCanvasElement,report:(status:SoftwareStatus)=>void):CompactRenderer|null {
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const worker=new Worker(new URL('./kerr.worker.ts',import.meta.url),{type:'module'});
  const send=(message:SoftwareRequest)=>worker.postMessage(message);
  let id=0,revision=0,key='',last:KerrPixels|undefined;
  // Finish one preview while keeping only the most recent requested pose.
  // Cancelling on every animation frame can starve the WASM tracer forever.
  let tracingPreview=false,pending:KerrImage|undefined;
  let failed=false;
  const fail=()=>{
    if(!key)return;
    failed=true;last=undefined;pending=undefined;tracingPreview=false;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    report('failed');
  };
  worker.onmessage=({data}:MessageEvent<KerrPixels&{id:number; preview?:boolean;failed?:boolean}>)=>{
    if(data.id!==id)return;
    if(data.failed){fail();return;}
    canvas.width=data.width;canvas.height=data.height;
    ctx.putImageData(new ImageData(data.pixels,data.width,data.height),0,0);
    last=data;
    if(tracingPreview){
      tracingPreview=!!pending;
      if(pending){send({id:++id,frame:pending,preview:true});pending=undefined;}
    }
    if(!data.preview)report('ready');
  };
  worker.onerror=fail;
  return {
    software:true,
    setSky(pixels,width,height){revision++;send({sky:{pixels,width,height}});},
    setStars(stars){revision++;send({stars});},
    render(view){
      if(!view){
        pending=undefined;tracingPreview=false;
        if(key){key='';failed=false;last=undefined;send({id:++id});ctx.clearRect(0,0,canvas.width,canvas.height);report('ready');}
        return false;
      }
      // Avoid re-fetching a failed module whenever a star batch arrives.
      if(failed)return false;
      const {object,observer,camera,width,height,exposure,ratio,bolometric:total,artistic:art,
        backgroundExposure:skyExposure,relativeOffset:offset,showDisc:disc,preview,grid}=view;
      const unit=SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS*object.massSolar*.5,p=object.positionParsec;
      const relative=offset??{x:observer.x-p.x,y:observer.y-p.y,z:observer.z-p.z};
      const scale=(v:Vector3,f:number)=>({x:v.x*f,y:v.y*f,z:v.z*f});
      const basis=createCameraBasis(camera),tan=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
      const factor=Math.min(1,Math.sqrt((preview?17500:230400)/(width*height)));
      const axes=discFrame(object);
      const frame:KerrImage={mass:object.massSolar,ratio,art,total,exposure,skyExposure,grid,ambient:view.ambient,starGain:view.starGain,axes,rays:{
        width:Math.max(1,Math.round(width*factor)),height:Math.max(1,Math.round(height*factor)),
        eye:toDisc(axes,scale(relative,1/unit)),forward:toDisc(axes,basis.forward),right:toDisc(axes,scale(basis.right,tan)),
        up:toDisc(axes,scale(basis.up,tan*height/width)),spin:object.spin,disc,
      }};
      const next=JSON.stringify([frame,preview,revision]);
      if(next!==key){
        key=next;report('tracing');
        if(preview&&tracingPreview)pending=frame;
        else {
          pending=undefined;tracingPreview=preview;
          send({id:++id,frame,preview});
        }
      }
      return true;
    },
    sourceDirectionAtPixel(x,y){
      if(!last)return null;
      const {width,height,directions}=last;
      const j=3*(Math.min(width-1,Math.floor(x*width))+width*Math.min(height-1,Math.floor(y*height)));
      return directions[j]||directions[j+1]||directions[j+2]?{x:directions[j],y:directions[j+1],z:directions[j+2]}:null;
    },
    animateDisc(){},
    dispose(){worker.terminate();},
  };
}
