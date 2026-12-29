import { KERR_WASM, RAY_BATCH, RAY_STRIDE, kerrKernel } from '../physics/kerr-wasm.ts';
import { loadSkyBinary } from './sky-assets.ts';
import { renderKerrImage, type KerrImage, type LensSky } from './kerr-raster.ts';

export type SoftwareRequest = {sky:LensSky} | {stars:Uint16Array} |
  {id:number; frame?:KerrImage; preview?:boolean};
let initialising:ReturnType<typeof kerrKernel>|undefined;
let sky:LensSky|undefined,stars:Uint16Array|undefined;
interface Job { id:number; frame:KerrImage; key:string; preview:boolean }
let current:Job|undefined,cache:{key:string;data:Float32Array}|undefined;

async function trace(job:Job,rays=job.frame.rays,preview=job.preview):Promise<void> {
  const kernel=await (initialising??=loadSkyBinary(KERR_WASM).then(kerrKernel).catch(error=>{
    initialising=undefined;
    throw error;
  }));
  if(current!==job)return;
  const {width,height}=rays;
  const cached=!preview && cache?.key===job.key ? cache.data : null;
  if(!cached && !preview) {
    const scale=Math.min(1,Math.sqrt(17500/(width*height)));
    if(scale<.8)await trace(job,{...rays,width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))},true);
  }
  if(current!==job)return;
  const data=cached ?? new Float32Array(width*height*RAY_STRIDE);
  if(!cached) {
    for(let start=0;start<width*height;start+=RAY_BATCH){
      kernel(rays,start,Math.min(RAY_BATCH,width*height-start),data);
      // The integrator uses the spin frame. Store escaped rays in the
      // Galactic frame once, before either the shading pass or cache reuse.
      const axes=job.frame.axes;
      if(axes)for(let k=start*RAY_STRIDE;k<Math.min(start+RAY_BATCH,width*height)*RAY_STRIDE;k+=RAY_STRIDE){
        const x=data[k],y=data[k+1],z=data[k+2];
        data[k]=x*axes.x.x+y*axes.y.x+z*axes.z.x;
        data[k+1]=x*axes.x.y+y*axes.y.y+z*axes.z.y;
        data[k+2]=x*axes.x.z+y*axes.y.z+z*axes.z.z;
      }
      // Let a departure or a newer camera supersede this work.
      if(start+RAY_BATCH<width*height)await new Promise(resolve=>setTimeout(resolve,0));
      if(current!==job)return;
    }
    if(!preview)cache={key:job.key,data};
  }
  const out=renderKerrImage({...job.frame,rays},data,sky,stars);
  self.postMessage({id:job.id,...out,preview},{transfer:[out.pixels.buffer,out.directions.buffer]});
}

self.onmessage=({data}:MessageEvent<SoftwareRequest>)=>{
  if('sky' in data){sky=data.sky;return;}
  if('stars' in data){stars=data.stars;return;}
  if(!data.frame){current=undefined;cache=undefined;return;}
  const key=JSON.stringify([data.frame.rays,data.frame.axes]);
  // A new background, exposure or temperature does not change the rays.
  // Keep tracing and shade with the most recent inputs on completion.
  if(current?.key===key && current.preview===!!data.preview){
    current.id=data.id;current.frame=data.frame;return;
  }
  const job={id:data.id,frame:data.frame,key,preview:!!data.preview};
  current=job;
  void trace(job).catch(error=>{
    if(current!==job)return;
    console.error('Software Kerr rendering failed',error);
    self.postMessage({id:job.id,failed:true});
  }).finally(()=>{if(current===job)current=undefined;});
};
