import { addVector, dotProduct, normalizeVector, scaleVector, subtractVector, vectorLength, type Vector3 } from '../physics/vector.ts';
import type { DeepSkyImageSource } from './deep-sky-image-catalog.ts';
import { createCameraBasis } from './projection.ts';
import { SOLAR_ORIGIN } from './stellar-buffer.ts';
import { smooth } from './stellar-luminosity.ts';

// Catalogue dimensions and astrometric axes are measured in the plane of the
// image. Depth is illustrative. Never attach a reconstructed cloud to the eye.
export function volumeFrame(source:DeepSkyImageSource) {
  const forward=normalizeVector(subtractVector(source.positionParsec,SOLAR_ORIGIN));
  const radius=Math.max(source.majorPhysicalDiameterParsec,source.minorPhysicalDiameterParsec)/2;
  if(source.imageRightUnit && source.imageUpUnit)
    return {right:source.imageRightUnit,up:source.imageUpUnit,forward,radius};
  const basis=createCameraBasis({azimuthDegrees:Math.atan2(forward.y,forward.x)*180/Math.PI,
    elevationDegrees:Math.asin(forward.z)*180/Math.PI,horizontalFieldOfViewDegrees:60});
  const angle=source.positionAngleDegrees*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  return {
    right:subtractVector(scaleVector(basis.right,cos),scaleVector(basis.up,sin)),
    up:addVector(scaleVector(basis.right,sin),scaleVector(basis.up,cos)),forward,radius,
  };
}

type Frame=ReturnType<typeof volumeFrame>;
export function inVolumeFrame({right,up,forward}:Frame,v:Vector3){
  return [dotProduct(v,right),dotProduct(v,up),dotProduct(v,forward)] as const;
}
export function volumeWeight(source:DeepSkyImageSource,observer:Vector3) {
  if(source.redshift)return 0;
  const diameter=Math.max(source.majorPhysicalDiameterParsec,source.minorPhysicalDiameterParsec);
  const distance=vectorLength(subtractVector(observer,source.positionParsec));
  return smooth((4.5-distance/diameter)/2.5);
}

export interface SourcePixels { width:number; height:number; data:Uint8ClampedArray }
export const VOLUME_STRIDE=7;
// Separate small local maxima before integrating a column. Otherwise a
// foreground star in the photograph would appear as a long luminous tube.
// Opening (erosion then dilation) preserves extended bright structures.
function extendedLight(values:Float32Array,width:number,height:number,radius:number){
  let src=values.slice(),out=new Float32Array(src.length);
  for(const erosion of [true,false])for(const stride of [1,width]){
    const size=stride===1?width:height;
    for(let i=0;i<src.length;i++){
      const x=stride===1?i%width:Math.floor(i/width);
      const end=i+Math.min(radius,size-x-1)*stride;
      let value=src[i];
      for(let j=i-Math.min(radius,x)*stride;j<=end;j+=stride)
        value=erosion?Math.min(value,src[j]):Math.max(value,src[j]);
      out[i]=value;
    }
    [src,out]=[out,src];
  }
  return src;
}

/** The dispersed light is integrated as a continuous 3-D density. The high
 * spatial frequencies (stellar peaks) need individual points and parallax,
 * especially for clusters: drawing a gas blob per bright pixel loses the stars. */
export function buildVolume(source:DeepSkyImageSource,{width,height,data}:SourcePixels){
  const {radius}=volumeFrame(source);
  const dx=source.majorPhysicalDiameterParsec/width/radius;
  const dy=source.minorPhysicalDiameterParsec/height/radius;
  const galaxy=source.objectClass==='galaxy',globular=source.objectClass==='globular-cluster';
  const open=source.objectClass==='open-cluster',shell=source.id==='helix-image';
  // Infer the long axis from the light distribution in this particular cutout.
  const energy=new Float32Array(width*height);
  let xx=0,xy=0,yy=0;
  for(let i=0;i<energy.length;i++){
    const j=4*i;
    const w=energy[i]=Math.max(data[j],data[j+1],data[j+2])*data[j+3]/65025;
    if(!galaxy)continue;
    const x=(i%width+.5-width/2)*dx,y=(height/2-Math.floor(i/width)-.5)*dy;
    xx+=w*x*x;xy+=w*x*y;yy+=w*y*y;
  }
  const angle=.5*Math.atan2(2*xy,xx-yy);
  const incline=source.id==='m31-image'?2.1:galaxy?.24:0;
  const slope=[-Math.sin(angle)*incline,Math.cos(angle)*incline] as const;
  const diffuse=new Uint8ClampedArray(data.length);
  // The DSS wide field includes a bright blue foreground star at
  // (0.289,0.56) in image coordinates. Exclude its halo from the depth
  // reconstruction only. Placing it on M31's disc creates a false cloud.
  if(source.id==='m31-image'){
    for(let i=0;i<energy.length;i++){
      const x=(i%width+.5)/width-.289,y=(Math.floor(i/width)+.5-height*.56)/width;
      const mask=smooth((x*x+y*y-.0016)/.0018);
      energy[i]*=mask;
      diffuse[4*i+3]=data[4*i+3]*mask;
    }
  }
  const baseLight=extendedLight(energy,width,height,Math.max(1,Math.round(Math.max(width,height)/158)));
  for(let i=0;i<energy.length;i++){
    if(!energy[i])continue;
    const peak=energy[i],base=baseLight[i];
    const residual=peak-base;
    const support=base/(base+.011);
    const extended=base+residual*(1-smooth(residual/.17))*.72;
    const factor=extended/peak*support;
    for(let j=0;j<3;j++)diffuse[4*i+j]=data[4*i+j]*factor;
    if(source.id!=='m31-image')diffuse[4*i+3]=data[4*i+3];
  }
  // A fixed sequence preserves each peak's location on a return visit.
  let seed=7219;
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  const points:number[]=[];
  for(let y=2;y<height-2;y++)for(let x=2;x<width-2;x++){
    const i=y*width+x,peak=energy[i];
    if(peak<.035)continue;
    // Keep one peak per resolution element. For dense globular clusters,
    // include faint unresolved members sampled from the projected light.
    const maximum=Math.max(energy[i-1],energy[i+1],energy[i-width],energy[i+width],
      energy[i-width-1],energy[i-width+1],energy[i+width-1],energy[i+width+1]);
    const base=.25*(energy[i-2]+energy[i+2]+energy[i-2*width]+energy[i+2*width]);
    const bright=peak>=maximum && (peak-base>.052 || (open&&peak>.92 && peak>energy[i-1]&&peak>energy[i-width]));
    if(!bright&&(!globular||random()>.25*peak))continue;
    const u=(x+.5-width/2)*dx,v=(height/2-y-.5)*dy;
    const depth=globular?.12+.53*Math.hypot(u,v):open?.46:galaxy?.055:.18;
    const z=slope[0]*u+slope[1]*v+depth*(random()+random()+random()-1.5);
    const luminosity=bright?Math.min(1,.34*peak+1.05*(peak-base)):peak*(.11+.34*random());
    const localSupport=galaxy?smooth(baseLight[i]/.22):1;
    const gain=localSupport*luminosity*diffuse[4*i+3]/(65025*peak);
    if(gain<.000025)continue;
    points.push(u,v,z,luminosity,data[4*i]*gain,data[4*i+1]*gain,data[4*i+2]*gain);
  }
  return {vertices:new Float32Array(points),diffuse,slope,shape:galaxy?1:shell?2:globular?3:open?4:0,
    halfWidth:width*dx/2,halfHeight:height*dy/2};
}
