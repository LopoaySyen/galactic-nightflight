import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {kerrKernel,KERR_WASM,RAY_STRIDE} from '../lib/physics/kerr-wasm.ts';
import {normalizeVector} from '../lib/physics/vector.ts';
import {traceKerrRay,kerrIsco} from '../lib/physics/kerr.ts';
import {renderKerrImage} from '../lib/rendering/kerr-raster.ts';

const bytes=await readFile(new URL('../public'+KERR_WASM,import.meta.url));
const kernel=await kerrKernel(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
const zero={x:0,y:0,z:0};

test('C++ batch rays agree with the independent small-step solver for capture, first crossings and redshift',()=>{
  const data=new Float32Array(RAY_STRIDE);
  let hits=0;
  for(const spin of [-.95,0,.7,.95])for(const tilt of [8,20,84]) {
    const t=tilt*Math.PI/180,c=Math.cos(t),s=Math.sin(t),eye={x:-360*c,y:0,z:360*s};
    for(const h of [-29,-9,-5,-3,0,3,5,8,21])for(const v of [-15,-3,0,3,9]){
      const forward=normalizeVector({x:c+v*s/360,y:h/360,z:-s+v*c/360});
      const ref=traceKerrRay(eye,forward,spin,.008,3000);
      const frame={eye,forward,right:zero,up:zero,spin,disc:true,width:1,height:1};
      kernel(frame,0,1,data);
      const id=[spin,tilt,h,v].join('/');
      assert.equal(data[3]>0,!!ref.hits.length,id);
      if(ref.hits.length){
        const hit=ref.hits[0]; hits++;
        assert.ok(data[3]>kerrIsco(spin)&&data[3]<80);
        assert.ok(Math.abs(data[3]/hit.radius-1)<1e-5,id);
        assert.ok(Math.abs(Math.sin(.5*(data[4]-hit.phi)))*2<.00005,id);
        assert.ok(Math.abs(data[5]/hit.g-1)<1e-5,id);
      }
      kernel({...frame,disc:false},0,1,data);
      assert.equal(data[3],0);
      assert.equal(data.slice(0,3).some(Boolean),ref.escaped,id);
      if(ref.escaped)assert.ok(Math.abs(Math.hypot(...data.slice(0,3))-1)<1e-6);
    }
  }
  assert.ok(hits>350);
});

test('software image preserves occlusion, direction picking, and the grid at infinity',()=>{
  const width=129,height=87,spin=.7,tilt=.14,c=Math.cos(tilt),s=Math.sin(tilt);
  const rays={width,height,spin,disc:true,eye:{x:-360*c,y:0,z:360*s},forward:{x:c,y:0,z:-s},
    right:{x:0,y:-.1,z:0},up:{x:.067*s,y:0,z:.067*c}};
  const data=new Float32Array(width*height*RAY_STRIDE);
  const frame={rays,mass:4e6,ratio:.01,exposure:-10,skyExposure:0,art:true,total:true,grid:false};
  const trace=()=>{for(let i=0;i<width*height;i+=1024)kernel(rays,i,Math.min(1024,width*height-i),data);};
  trace();
  const disc=renderKerrImage(frame,data);
  assert.ok(disc.pixels.some((v,i)=>i%4===0&&v>150));
  const thermal=renderKerrImage({...frame,art:false},data);
  assert.notDeepEqual(thermal.pixels,disc.pixels);
  rays.disc=false; trace();
  const shadow=renderKerrImage({...frame,grid:true},data);
  const mid=(width*height-1)/2;
  // Ordinary flight already has a sky beneath the local lens. During
  // initial loading only the shadow (captured rays) may occlude it.
  const pending=renderKerrImage({...frame,ambient:true},data);
  assert.equal(pending.pixels[4*mid+3],255);
  assert.equal(pending.pixels[3],0);
  const populated=renderKerrImage({...frame,ambient:true},data,{
    width:2,height:1,pixels:new Uint8ClampedArray([40,64,100,255,40,64,100,255])});
  assert.deepEqual([...populated.pixels.slice(0,4)],[40,64,100,255]);
  assert.deepEqual([...shadow.directions.slice(3*mid,3*mid+3)],[0,0,0]);
  assert.deepEqual([...shadow.pixels.slice(4*mid,4*mid+4)],[0,0,0,255]);
  assert.ok(shadow.pixels.some((v,i)=>i%4===2&&v>70));
  assert.ok(Math.hypot(...shadow.directions.slice(0,3))>.99);
});
