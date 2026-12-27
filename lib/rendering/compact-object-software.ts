import type { CompactRenderer } from './compact-object-gpu.ts';
import type { KerrImage, KerrPixels } from './kerr-raster.ts';
import type { SoftwareRequest } from './kerr.worker.ts';
import { SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS } from '../physics/gravitational-lensing.ts';
import { createCameraBasis } from './projection.ts';
import type { Vector3 } from '../physics/vector.ts';

export type SoftwareStatus='tracing'|'ready'|'failed';

/** For devices without float render targets. The worker returns the same
 * disc crossings and escape directions, with a static display pass. */
export function createSoftwareLens(canvas:HTMLCanvasElement,report:(status:SoftwareStatus)=>void):CompactRenderer|null {
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const worker=new Worker(new URL('./kerr.worker.ts',import.meta.url),{type:'module'});
  const send=(message:SoftwareRequest)=>worker.postMessage(message);
  let id=0,revision=0,key='',last:KerrPixels|undefined;
  let failed=false;
  const fail=()=>{
    if(!key)return;
    failed=true;last=undefined;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    report('failed');
  };
  worker.onmessage=({data}:MessageEvent<KerrPixels&{id:number; preview?:boolean;failed?:boolean}>)=>{
    if(data.id!==id)return;
    if(data.failed){fail();return;}
    canvas.width=data.width;canvas.height=data.height;
    ctx.putImageData(new ImageData(data.pixels,data.width,data.height),0,0);
    last=data;
    if(!data.preview)report('ready');
  };
  worker.onerror=fail;
  return {
    software:true,
    setSky(pixels,width,height){revision++;send({sky:{pixels,width,height}});},
    setStars(stars){revision++;send({stars});},
    render(view){
      if(!view){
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
      const frame:KerrImage={mass:object.massSolar,ratio,art,total,exposure,skyExposure,grid,rays:{
        width:Math.max(1,Math.round(width*factor)),height:Math.max(1,Math.round(height*factor)),
        eye:scale(relative,1/unit),forward:basis.forward,right:scale(basis.right,tan),
        up:scale(basis.up,tan*height/width),spin:object.spin,disc,
      }};
      const next=JSON.stringify([frame,preview,revision]);
      if(next!==key){key=next;report('tracing');send({id:++id,frame,preview});}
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
