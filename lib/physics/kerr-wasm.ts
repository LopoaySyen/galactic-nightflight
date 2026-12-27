import { kerrIsco } from './kerr.ts';
import type { Vector3 } from './vector.ts';

export const KERR_WASM = '/wasm/kerr-v1.wasm';
export const RAY_STRIDE = 12; // xyz at infinity, then up to three (r, phi, frequency shift)
export const RAY_BATCH = 8192;

export interface RayFrame {
  eye:Vector3;
  forward:Vector3;
  right:Vector3;
  up:Vector3;
  spin:number;
  disc:boolean;
  width:number;
  height:number;
}

interface Kernel {
  memory:WebAssembly.Memory;
  cameraData():number;
  rayData():number;
  traceBlock(start:number,count:number,width:number,height:number,spin:number,inner:number,disc:number):number;
}

export async function kerrKernel(binary:ArrayBuffer) {
  const {instance}=await WebAssembly.instantiate(binary,{math:{atan2:Math.atan2,cos:Math.cos,sin:Math.sin}});
  const core=instance.exports as unknown as Kernel;
  const basis=new Float64Array(core.memory.buffer,core.cameraData(),12);
  const records=new Float32Array(core.memory.buffer,core.rayData(),RAY_BATCH*RAY_STRIDE);
  return (frame:RayFrame,start:number,count:number,dest:Float32Array)=>{
    let j=0;
    for(const v of [frame.eye,frame.forward,frame.right,frame.up]){
      basis[j++]=v.x; basis[j++]=v.y; basis[j++]=v.z;
    }
    if(!core.traceBlock(start,count,frame.width,frame.height,frame.spin,kerrIsco(frame.spin),Number(frame.disc)))
      throw new RangeError('Unsupported ray batch size');
    dest.set(records.subarray(0,count*RAY_STRIDE),start*RAY_STRIDE);
  };
}
