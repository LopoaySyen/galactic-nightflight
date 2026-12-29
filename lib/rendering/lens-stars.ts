import type {Vector3} from '../physics/vector.ts';
import type {ObservationMode} from './contracts.ts';
import {PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND} from '../physics/kinematics.ts';
import {STAR_STRIDE} from './stellar-buffer.ts';

// Each sky cell stores its brightest source's sub-cell direction and colour.
// A photographed point sprite gets enormous when magnified near a caustic.
// Recover the point-spread function in the final image instead.
export const LENS_COLS = 1024, LENS_ROWS = LENS_COLS / 2;
export interface LensStarField {
  sources: Float32Array[];
  origin: Vector3;
  epoch: number;
}
export function packLensStars(field: LensStarField, eye: Vector3, time: number, distanceCut: number,
  mode: ObservationMode, stops: number, enhanced: boolean, dest = new Uint16Array(LENS_COLS * LENS_ROWS * 4)) {
  dest.fill(0);
  const dt = (time - field.epoch) * PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND;
  const ox = field.origin.x-eye.x, oy = field.origin.y-eye.y, oz = field.origin.z-eye.z;
  const gain = (mode==='camera'?154:mode==='near-infrared'?178:mode==='dark-adapted'?155:105) * 2**stops;
  const limit = mode==='camera'?12.4:mode==='near-infrared'?12:mode==='dark-adapted'?7.1:6.2;
  for (const vertices of field.sources) for(let j=0;j<vertices.length;j+=STAR_STRIDE) {
    const x=vertices[j]+ox+vertices[j+3]*dt, y=vertices[j+1]+oy+vertices[j+4]*dt, z=vertices[j+2]+oz+vertices[j+5]*dt;
    const d2=x*x+y*y+z*z;
    if (d2 <= distanceCut*distanceCut) continue;
    const apparent = vertices[j+6]+2.5*Math.log10(d2)-5;
    if (apparent > limit) continue;
    const energy=gain*10**(-.4*apparent), level=energy/(1+energy);
    const u=(Math.atan2(y,x)/(2*Math.PI)+.5)*LENS_COLS;
    const v=Math.min(LENS_ROWS-1e-7,(.5-Math.asin(z/Math.sqrt(d2))/Math.PI)*LENS_ROWS);
    const index=4*(Math.floor(v)*LENS_COLS+Math.floor(u)%LENS_COLS);
    const signal=Math.round(255*level**.45);
    if ((dest[index+3]&255)>=signal) continue;
    const white=mode==='camera'?(enhanced?.06-.04*level:.52-.18*level):mode==='near-infrared'?.29-.17*level:.65;
    const channel=(c:number)=>Math.round(255*(white+(1-white)*Math.max(0,c)**(mode==='camera'&&enhanced?1.42:1))**(1/2.2));
    const ir=mode==='near-infrared';
    dest[index]=Math.round(65535*(u-Math.floor(u)));
    dest[index+1]=Math.round(65535*(v-Math.floor(v)));
    dest[index+2]=(channel(ir?1:vertices[j+7])<<8)|channel(ir?.56+.18*vertices[j+7]:vertices[j+8]);
    dest[index+3]=(channel(ir?.72+.12*vertices[j+9]:vertices[j+9])<<8)|signal;
  }
  return dest;
}

export const lensStarGlsl=`
uniform highp usampler2D stars;
uniform float pixelSolidAngle, starGain;
vec3 lensStars(vec2 uv,vec2 dx,vec2 dy) {
  vec2 size=vec2(textureSize(stars,0));
  dx*=size;dy*=size;
  float det=dx.x*dy.y-dx.y*dy.x;
  // Compare solid angles on the source sphere and the image plane.
  // A compressed patch covers many stars, each carrying less flux. Fade
  // continuously into the unresolved sky at the sampling limit.
  float coverage=abs(det)*max(1e-4,sin(3.14159265*uv.y));
  if(abs(det)<1e-11 || coverage>=4.0)return vec3(0.0);
  float mu=min(8.0,pixelSolidAngle/(coverage*pow(6.283185307/size.x,2.0)));
  float resolved=1.0-smoothstep(.08,4.0,coverage);
  vec2 extent=min(vec2(1.0),2.6*(abs(dx)+abs(dy)));
  vec2 p=uv*size, local=fract(p);
  ivec2 origin=ivec2(floor(p));
  vec3 light=vec3(0.0);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 offset=vec2(i,j)-local;
    if(any(greaterThan(abs(offset+.5),extent+.5)))continue;
    ivec2 cell=origin+ivec2(i,j);
    if(cell.y<0||cell.y>=int(size.y))continue;
    cell.x=(cell.x+int(size.x))%int(size.x);
    uvec4 star=texelFetch(stars,cell,0);
    if(star.w==0u)continue;
    vec2 d=offset+vec2(star.xy)/65535.0;
    vec2 image=vec2(d.x*dy.y-d.y*dy.x,d.y*dx.x-d.x*dx.y)/det;
    float level=pow(float(star.w&255u)/255.0,1.0/.45);
    float energy=starGain*mu*level/max(.001,1.0-level);
    float signal=pow(energy/(1.0+energy),.45)*resolved;
    vec3 rgb=vec3(star.z>>8u,star.z&255u,star.w>>8u)/255.0;
    float width=.43+.35*signal*signal;
    float r2=dot(image,image);
    light+=rgb*signal*(exp(-.5*r2/(width*width))+.043*signal*exp(-.25*r2));
  }
  return light;
}`;
