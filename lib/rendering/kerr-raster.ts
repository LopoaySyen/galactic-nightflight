import { discMaterial, discSample } from './disc-material.ts';
import { RAY_STRIDE, type RayFrame } from '../physics/kerr-wasm.ts';
import { kerrDiscProfile } from '../physics/kerr.ts';
import { thermalSpectrumTexture } from '../physics/schwarzschild.ts';
import { LENS_COLS, LENS_ROWS } from './lens-stars.ts';
import type { DiscFrame } from './disc-frame.ts';

export interface KerrImage {
  rays:RayFrame;
  mass:number;
  ratio:number;
  exposure:number;
  skyExposure:number;
  art:boolean;
  total:boolean;
  grid:boolean;
  axes?:DiscFrame;
  ambient?:boolean;
  starGain?:number;
}
export type LensSky = {width:number; height:number; pixels:Uint8ClampedArray};
export interface KerrPixels {
  pixels:Uint8ClampedArray<ArrayBuffer>;
  directions:Float32Array<ArrayBuffer>;
  width:number;
  height:number;
}

const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const smooth=(x:number)=>clamp(x)**2*(3-2*clamp(x));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const fract=(x:number)=>x-Math.floor(x);
function thermalResponse(bands:Uint8Array,channel:number,x:number){
  const k=Math.min(Math.floor(x),1022),i=(channel*1024+k)*4;
  return 2**(mix(bands[i]*256+bands[i+1],bands[i+4]*256+bands[i+5],x-k)*(160/65535)-80);
}

// The software path uses the same material at phase zero.
function gas(radius:number,phi:number,shift:number,power:number,colour:number[]) {
  const cloud=discSample(discMaterial(),radius,phi);
  const heat=.56+.65*Math.log(shift)+.31*Math.log(7/radius)+.28*(cloud-.5);
  const t=smooth(heat/.56),u=smooth((heat-.51)/.46);
  colour[0]=mix(1,.89,u);
  colour[1]=mix(mix(.116,.55,t),.95,u);
  colour[2]=mix(mix(.021,.21,t),1,u);
  const strength=13.4*power*2**(5.6*(cloud-.5));
  for(let c=0;c<3;c++)colour[c]=1-1/Math.sqrt(1+strength*colour[c]);
}

// Match the source-sphere derivatives used by the GPU, including wrap at
// the longitude seam. Opposite sides of the shadow have no common footprint.
function skyCoordinates(data:Float32Array) {
  const uv=new Float32Array(data.length/RAY_STRIDE*2);
  for(let k=0,j=0;k<data.length;k+=RAY_STRIDE,j+=2) {
    const x=data[k],y=data[k+1],z=data[k+2];
    if(!x&&!y&&!z) {uv[j+1]=-1;continue;}
    uv[j]=Math.atan2(y,x)/(2*Math.PI)+.5;
    uv[j+1]=Math.acos(Math.max(-1,Math.min(1,z)))/Math.PI;
  }
  return uv;
}

function gridLine(coordinate:number,span:number) {
  const distance=Math.abs(fract(coordinate+.5)-.5);
  return (1-smooth((distance/Math.max(1e-5,span)-.16)/.8))*(1-smooth((span-.18)/.52));
}

function sampleStars(rgb:number[],stars:Uint16Array,u:number,v:number,duX:number,dvX:number,duY:number,dvY:number,
  pixel:number,transmission:number,starGain:number) {
  const ax=duX*LENS_COLS,ay=dvX*LENS_ROWS,bx=duY*LENS_COLS,by=dvY*LENS_ROWS;
  const det=ax*by-ay*bx,coverage=Math.abs(det)*Math.max(1e-4,Math.sin(v*Math.PI));
  if(Math.abs(det)<1e-11||coverage>=4)return;
  const mu=Math.min(8,(pixel*LENS_ROWS/Math.PI)**2/coverage),resolved=1-smooth((coverage-.08)/3.92);
  const x=u*LENS_COLS,y=v*LENS_ROWS;
  const rx=Math.min(1,2.6*(Math.abs(ax)+Math.abs(bx))),ry=Math.min(1,2.6*(Math.abs(ay)+Math.abs(by)));
  let red=0,green=0,blue=0;
  for(let j=Math.max(0,Math.floor(y-ry));j<=Math.min(LENS_ROWS-1,Math.floor(y+ry));j++) {
    for(let i=Math.floor(x-rx);i<=Math.floor(x+rx);i++) {
      const cell=4*(j*LENS_COLS+(i+LENS_COLS)%LENS_COLS);
      const signal=stars[cell+3];
      if(!signal)continue;
      const dx=i-x+stars[cell]/65535,dy=j-y+stars[cell+1]/65535;
      const r2=((dx*by-dy*bx)**2+(dy*ax-dx*ay)**2)/(det*det);
      if(r2>30)continue;
      const level=((signal&255)/255)**(1/.45),energy=starGain*mu*level/Math.max(.001,1-level);
      const intensity=(energy/(1+energy))**.45*resolved,spread=.43+.35*intensity*intensity;
      const flux=intensity*(Math.exp(-.5*r2/(spread*spread))+.043*intensity*Math.exp(-.25*r2))/255;
      red+=(stars[cell+2]>>8)*flux;green+=(stars[cell+2]&255)*flux;blue+=(signal>>8)*flux;
    }
  }
  if(red||green||blue){
    rgb[0]+=transmission*red**2.2;rgb[1]+=transmission*green**2.2;rgb[2]+=transmission*blue**2.2;
  }
}

export function renderKerrImage(view:KerrImage,data:Float32Array,sky?:LensSky,stars?:Uint16Array):KerrPixels {
  const {width,height,spin}=view.rays;
  const profile=kerrDiscProfile(view.mass,spin,view.ratio);
  const thermal=thermalSpectrumTexture();
  const pixels=new Uint8ClampedArray(width*height*4),directions=new Float32Array(width*height*3);
  const exposure=2**view.exposure,background=2**view.skyExposure;
  const colour=[0,0,0],rgb=[0,0,0],uv=skyCoordinates(data);
  const pixel=2*Math.hypot(view.rays.right.x,view.rays.right.y,view.rays.right.z)/width;
  for(let i=0;i<width*height;i++){
    let coverage=1;
    if(view.ambient){
      const {eye,forward,right,up}=view.rays;
      const u=2*((i%width)+.5)/width-1,v=1-2*(Math.floor(i/width)+.5)/height;
      const x=forward.x+u*right.x+v*up.x,y=forward.y+u*right.y+v*up.y,z=forward.z+u*right.z+v*up.z;
      if(x*eye.x+y*eye.y+z*eye.z>=0)continue;
      const impact=Math.hypot(y*eye.z-z*eye.y,z*eye.x-x*eye.z,x*eye.y-y*eye.x)/Math.hypot(x,y,z);
      const cosine=-(x*eye.x+y*eye.y+z*eye.z)/(Math.hypot(x,y,z)*Math.hypot(eye.x,eye.y,eye.z));
      coverage=(1-smooth((impact-86)/42))*smooth(cosine/.19);
      if(!coverage)continue;
    }
    let transmission=1;
    const k=i*RAY_STRIDE;
    rgb.fill(0);
    for(let j=k+3;j<k+RAY_STRIDE;j+=3) {
      const radius=data[j],shift=data[j+2];
      if(!radius)break;
      const t=clamp((radius-profile.inner)/(80-profile.inner))*1023,lo=Math.min(1022,Math.floor(t));
      const temperature=shift*mix(profile.temperatures[lo*4],profile.temperatures[lo*4+4],t-lo);
      const bolometric=5.670374419e-8*temperature**4/Math.PI/1e10;
      if(view.art)gas(radius,data[j+1],shift,exposure*bolometric,colour);
      else{
        const band=clamp((Math.log10(Math.max(100,temperature))-2)/5)*1023;
        for(let c=0;c<3;c++)colour[c]=thermalResponse(thermal,c,band);
        const gain=view.total?bolometric/Math.max(1e-20,colour[0],colour[1],colour[2]):1;
        for(let c=0;c<3;c++)colour[c]=-Math.expm1(-colour[c]*gain*exposure);
      }
      const opacity=view.art?1-smooth((radius-44)/36):1;
      for(let c=0;c<3;c++)rgb[c]+=transmission*opacity*colour[c];
      transmission*=1-opacity;
      if(!transmission)break;
    }
    const x=data[k],y=data[k+1],z=data[k+2];
    if(transmission>0 && (x||y||z)) {
      if(transmission>.15){directions[i*3]=x;directions[i*3+1]=y;directions[i*3+2]=z;}
      if(view.ambient && (!sky||sky.width===1)){
        // Keep the already visible sky until the local panorama is ready.
        const opacity=1-transmission;
        for(let c=0;c<3;c++)pixels[i*4+c]=255*clamp(rgb[c]/Math.max(opacity,1e-6))**(1/2.2);
        pixels[i*4+3]=255*coverage*opacity;
        continue;
      }
      const index=i*2,u=uv[index],v=uv[index+1];
      if(sky) {
        const w=sky.width,h=sky.height,a=u*w-.5,b=Math.max(0,Math.min(h-1,v*h-.5));
        const x0=(Math.floor(a)+w)%w,x1=(x0+1)%w,y0=Math.floor(b)*w,y1=Math.min(h-1,Math.ceil(b))*w;
        for(let c=0;c<3;c++){
          const top=mix(sky.pixels[4*(y0+x0)+c],sky.pixels[4*(y0+x1)+c],fract(a));
          const bottom=mix(sky.pixels[4*(y1+x0)+c],sky.pixels[4*(y1+x1)+c],fract(a));
          rgb[c]+=transmission*(mix(top,bottom,fract(b))/255)**2.2*background;
        }
      }
      if(view.grid || stars) {
        const sx=i%width<width-1?1:width>1?-1:0,sy=i<width*(height-1)?1:height>1?-1:0;
        const right=index+2*sx,down=index+2*width*sy;
        if(uv[right+1]>=0 && uv[down+1]>=0){
          let ux=(uv[right]-u)*sx,uy=(uv[down]-u)*sy;
          ux-=Math.round(ux);uy-=Math.round(uy);
          const vx=(uv[right+1]-v)*sx,vy=(uv[down+1]-v)*sy;
          if(stars)sampleStars(rgb,stars,u,v,ux,vx,uy,vy,pixel,transmission,view.starGain??1);
          if(view.grid){
            const alpha=transmission*Math.max(gridLine(u*36,36*(Math.abs(ux)+Math.abs(uy))),
              gridLine(v*18,18*(Math.abs(vx)+Math.abs(vy))));
            rgb[0]+=alpha*.11;rgb[1]+=alpha*.23;rgb[2]+=alpha*.31;
          }
        }
      }
    }
    for(let c=0;c<3;c++)pixels[i*4+c]=255*clamp(rgb[c])**(1/2.2);
    pixels[i*4+3]=255*coverage;
  }
  return {width,height,pixels,directions};
}
