import { addVector, crossProduct, dotProduct, normalizeVector, scaleVector, subtractVector, vectorLength, type Vector3 } from '../physics/vector.ts';
import type { ViewCamera } from './contracts.ts';
import type { DeepSkyImageSource } from './deep-sky-image-catalog.ts';
import { createCameraBasis } from './projection.ts';
import { SOLAR_RADIUS_PC, type Destination } from './space-flight.ts';
import { benchmarkLinearRgbFromTemperature } from './spectrum.ts';
import { buildVolume, inVolumeFrame, volumeFrame, VOLUME_STRIDE } from './deep-sky-volume.ts';

export function stellarDisc(direction:Vector3|null,camera:ViewCamera,width:number,height:number,radius=SOLAR_RADIUS_PC){
  if(!direction)return;
  const distance=vectorLength(direction);
  if(distance<radius)return;
  const tangent=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
  const axis=normalizeVector(direction),sine=radius/distance;
  const front=dotProduct(axis,createCameraBasis(camera).forward);
  const limit=Math.min(Math.PI,Math.atan(tangent*Math.hypot(1,height/width))+Math.asin(sine)*1.4);
  if(front<Math.cos(limit)||sine*width<3*tangent*Math.max(.01,front))return;
  return {axis,sine};
}

export function resolvedStar(targets:Destination[],observer:Vector3,camera:ViewCamera,width:number,height:number){
  for(const target of targets){
    if(target.kind!=='star')continue;
    const disc=stellarDisc(subtractVector(target.centre,observer),camera,width,height,target.unit);
    if(disc)return {...disc,id:target.id,temperature:target.temperature??5772};
  }
}

export function stellarHit(disc:NonNullable<ReturnType<typeof stellarDisc>>,camera:ViewCamera,x:number,y:number,aspect:number){
  const {forward,right,up}=createCameraBasis(camera),tangent=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
  const u=(2*x-1)*tangent,v=(1-2*y)*tangent/aspect;
  const ray=normalizeVector(addVector(forward,addVector(scaleVector(right,u),scaleVector(up,v))));
  return dotProduct(ray,disc.axis)>0 && vectorLength(crossProduct(ray,disc.axis))<=disc.sine;
}

const memberVertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 member;
layout(location=1) in vec3 flux;
uniform vec3 eye,forward,right,up;
uniform vec2 size;
uniform float focal,gain;
out vec3 light;
void main(){
  vec3 v=member.xyz-eye;
  float z=dot(v,forward);
  if(z<=0.0){gl_Position=vec4(0.,0.,2.,1.);gl_PointSize=1.;light=vec3(0.);return;}
  vec2 uv=vec2(dot(v,right),dot(v,up))/z;
  gl_Position=vec4(2.*focal*uv/size,0.,1.);
  float gainNear=min(3.,1.9/length(v));
  gl_PointSize=clamp(5.+6.*member.w*gainNear,5.,16.);
  light=flux*gain*gainNear;
}`;
const memberFragment=`#version 300 es
precision highp float;
in vec3 light;
out vec4 colour;
void main(){
  vec2 p=gl_PointCoord-.5;
  float r=dot(p,p);
  vec3 value=light*(exp(-82.*r)+.085*exp(-13.*r));
  colour=vec4(value,max(max(value.r,value.g),value.b));
}`;

// Integrate a finite, world-fixed emitting volume, including from inside it.
// The photograph constrains projected colours. Depth distributions below are
// illustrative, not measured distances to individual pixels or cloud fronts.
const cloudFragment=`#version 300 es
precision highp float;
uniform highp sampler3D turbulence;
uniform sampler2D photo;
uniform vec3 eye,forward,right,up;
uniform vec2 halfSize,slope;
uniform float gain;
uniform int shape;
in vec2 plane;
out vec4 colour;
float column(float z,float sigma){
  float t=z/sigma;
  return .39894228/sigma*exp(-.5*t*t);
}
void main(){
  vec3 d=normalize(forward+right*plane.x+up*plane.y);
  vec3 o=eye;
  // A sheared disc for inclined galaxies. Intersect its support before
  // integration, retaining distance in the original physical frame.
  d.z-=dot(d.xy,slope);
  o.z-=dot(o.xy,slope);
  float depth=shape==1?.42:shape==2?.82:shape==3?.94:.62;
  vec3 box=vec3(halfSize,depth);
  vec3 inv=1./mix(vec3(1.e-7),d,greaterThan(abs(d),vec3(1.e-7)));
  vec3 a=(-box-o)*inv,b=(box-o)*inv;
  vec3 entry=min(a,b),leave=max(a,b);
  float beginAt=max(0.,max(max(entry.x,entry.y),entry.z));
  float endAt=min(min(leave.x,leave.y),leave.z);
  if(beginAt>=endAt){colour=vec4(0.);return;}
  vec3 sum=vec3(0.);
  float width=endAt-beginAt;
  int steps=int(clamp(32.+42.*length(d.xy)*width,32.,96.));
  float stepSize=width/float(steps);
  // Use a coarser mip when one oblique step spans many texture pixels.
  float stride=length(d.xy*vec2(textureSize(photo,0))/halfSize)*.5*stepSize;
  float lod=max(0.,log2(max(.01,stride*.38)));
  for(int i=0;i<steps;i++){
    vec3 p=o+d*(beginAt+(float(i)+.5)*stepSize);
    vec2 uv=p.xy/halfSize*vec2(.5,-.5)+.5;
    vec4 texel=textureLod(photo,uv,lod);
    if(texel.a<.003)continue;
    float r2=dot(p.xy,p.xy);
    float density;
    if(shape==1){
      float bulge=.76*exp(-48.*r2);
      density=mix(column(p.z,.027),column(p.z,.13),bulge);
    }else if(shape==2){
      float arc=.44*sqrt(max(.01,1.-r2/.43));
      density=.5*(column(p.z-arc,.069)+column(p.z+arc,.069));
    }else if(shape==3){
      density=.73*column(p.z,.057+.49*sqrt(r2));
    }else{
      float fold=texture(turbulence,vec3(p.xy*.075,.28)).r-.5;
      float z=p.z-.21*fold;
      density=.68*column(z,.023)+.32*column(z,.167);
    }
    float noise=texture(turbulence,p*.29).r;
    float detail=texture(turbulence,p*1.47).r;
    density*=.62+.53*noise+.23*detail;
    sum+=texel.rgb*texel.a*density;
  }
  sum*=stepSize*gain;
  // Avoid a solid white wall when an edge-on view crosses many columns.
  sum/=1.+.22*max(vec3(0.),sum-.45);
  colour=vec4(sum,max(max(sum.r,sum.g),sum.b));
}`;
const sunVertex=`#version 300 es
out vec2 plane;
void main(){
  plane=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(plane,0.,1.);
}`;
const sunFragment=`#version 300 es
precision highp float;
in vec2 plane;
uniform vec3 axis,forward,right,up,tint;
uniform vec3 miss,missRight,missUp;
uniform float cellScale,heat;
out vec4 colour;
float hash(vec3 p){
  p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
float grain(vec3 v){
  vec3 p=floor(v),d=fract(v);d=d*d*(3.-2.*d);
  vec3 a=vec3(1.,0.,0.),b=a.zxy,c=a.yzx;
  return mix(mix(mix(hash(p),hash(p+a),d.x),mix(hash(p+b),hash(p+a+b),d.x),d.y),
    mix(mix(hash(p+c),hash(p+a+c),d.x),mix(hash(p+b+c),hash(p+1.),d.x),d.y),d.z);
}
void main(){
  vec3 raw=forward+plane.x*right+plane.y*up;
  vec3 ray=normalize(raw);
  vec3 impact=(miss+plane.x*missRight+plane.y*missUp)/length(raw);
  float rho=length(impact);
  float edge=clamp(fwidth(rho)*.7,.0001,.36);
  if(dot(ray,axis)<=0. || rho>=1.55){colour=vec4(0.);return;}
  float halo=.15*exp(-11.*max(0.,rho-1.));
  float cover=1.-smoothstep(1.-edge,1.+edge,rho);
  vec3 warm=tint;
  if(cover<=0.){colour=vec4(halo*warm,halo);return;}
  float mu=sqrt(max(0.,1.-rho*rho));
  // Near root of the ray/sphere intersection, in solar radii. Activity and
  // granulation stay on the star, including across an off-axis flyby.
  vec3 normal=normalize(cross(ray,impact)-mu*ray);
  float coarse=grain(normal*27.*cellScale);
  float details=.07*(grain(normal*180.*cellScale)-.5)+.095*(grain(normal*510.*cellScale)-.5)+.065*(coarse-.5);
  float band=1.-smoothstep(.26,.63,abs(normal.z));
  float activity=grain(normal*14.*sqrt(cellScale)+10.*heat)+.16*(coarse-.5)+.08*(grain(normal*110.)-.5);
  float spots=(.48*smoothstep(.895,.96,activity)+.52*smoothstep(.944,.98,activity))*band;
  float hot=smoothstep(.55,1.,heat);
  float signal=(.4+.6*mu)*(1.+details*(1.-.72*hot))*(1.-.72*spots*(1.-hot));
  vec3 limb=mix(vec3(1.,.74,.51),vec3(.96,.98,1.),hot);
  vec3 disc=tint*mix(limb,vec3(1.),sqrt(mu))*pow(vec3(signal),vec3(.46,.53,.62));
  colour=vec4(mix(halo*warm,disc,cover),mix(halo,1.,cover));
}`;

// One lazily allocated context for the nearest resolved source. Volumes are
// composited onto the photographic layer. A stellar surface occludes stars.
export function createNeighbourhood(canvas:HTMLCanvasElement) {
  const context=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false});
  if(!context)return null;
  const gl=context;
  function program(vertex:string,fragment:string){
    const program=gl.createProgram()!;
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
      const shader=gl.createShader(type)!;
      gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)??'Shader error');
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)??'Link error');
    return program;
  }
  let sun:WebGLProgram,members:WebGLProgram,gas:WebGLProgram;
  try{
    sun=program(sunVertex,sunFragment);
    members=program(memberVertex,memberFragment);
    gas=program(sunVertex,cloudFragment);
  }
  catch(error){console.warn(error);return null;}
  const buffer=gl.createBuffer();
  const photo=gl.createTexture(),turbulence=gl.createTexture();
  let current:HTMLCanvasElement|undefined;
  let field:ReturnType<typeof buildVolume>;
  const noise=new Uint8Array(48**3);
  let seed=3981;
  for(let i=0;i<noise.length;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;noise[i]=seed>>>24;}
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_3D,turbulence);
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,48,48,48,0,gl.RED,gl.UNSIGNED_BYTE,noise);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,photo);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const begin=(p:WebGLProgram,width:number,height:number)=>{
    const scale=Math.min(1,Math.sqrt(1800000/(width*height)));
    const w=Math.round(width*scale),h=Math.round(height*scale);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.useProgram(p);gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT);
    return (name:string)=>gl.getUniformLocation(p,name);
  };
  return {
    surface(disc:NonNullable<ReturnType<typeof resolvedStar>>,camera:ViewCamera,width:number,height:number){
      if(gl.isContextLost())return false;
      const uniform=begin(sun,width,height),basis=createCameraBasis(camera);
      const tangent=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
      const vector=(name:string,v:Vector3)=>gl.uniform3f(uniform(name),v.x,v.y,v.z);
      // Evaluate the nearly parallel basis cross products in double precision
      // before projection, even when the angular diameter is below 1e-7 rad.
      const miss=(axis:Vector3)=>scaleVector(crossProduct(axis,disc.axis),1/disc.sine);
      const right=scaleVector(basis.right,tangent),up=scaleVector(basis.up,tangent*height/width);
      vector('axis',disc.axis);vector('forward',basis.forward);
      vector('right',right);vector('up',up);
      vector('miss',miss(basis.forward));vector('missRight',miss(right));vector('missUp',miss(up));
      gl.uniform1f(uniform('heat'),Math.max(0,Math.min(1,(disc.temperature-3000)/6200)));
      const [r,g,b]=benchmarkLinearRgbFromTemperature(disc.temperature);
      gl.uniform3f(uniform('tint'),r**.55,g**.55,b**.55);
      gl.uniform1f(uniform('cellScale'),disc.id==='hip-11767'?.17:disc.id==='hip-69673'?.34:disc.id==='hip-70890'?.69:1);
      gl.disable(gl.BLEND);gl.drawArrays(gl.TRIANGLES,0,3);return true;
    },
    volume(image:HTMLCanvasElement,source:DeepSkyImageSource,observer:Vector3,camera:ViewCamera,
      ctx:CanvasRenderingContext2D,gain:number){
      if(gl.isContextLost())return false;
      const {width,height}=ctx.canvas;
      const uniform=begin(gas,width,height),basis=createCameraBasis(camera),frame=volumeFrame(source);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      if(image!==current){
        const sample=document.createElement('canvas'),q=sample.getContext('2d');
        if(!q)return false;
        const scale=Math.min(1,840/Math.max(image.width,image.height));
        sample.width=Math.round(image.width*scale);sample.height=Math.round(image.height*scale);
        q.drawImage(image,0,0,sample.width,sample.height);
        field=buildVolume(source,q.getImageData(0,0,sample.width,sample.height));
        gl.bufferData(gl.ARRAY_BUFFER,field.vertices,gl.STATIC_DRAW);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,sample.width,sample.height,0,gl.RGBA,gl.UNSIGNED_BYTE,field.diffuse);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,4*VOLUME_STRIDE,0);
        gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,4*VOLUME_STRIDE,16);
        current=image;
      }
      const tangent=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
      const pose=(program:WebGLProgram,scale:number)=>{
        gl.useProgram(program);
        const vector=(name:string,v:Vector3)=>gl.uniform3f(gl.getUniformLocation(program,name),...inVolumeFrame(frame,v));
        vector('eye',scaleVector(subtractVector(observer,source.positionParsec),1/frame.radius));
        vector('forward',basis.forward);vector('right',scaleVector(basis.right,scale));
        vector('up',scaleVector(basis.up,program===gas?scale*height/width:1));
      };
      pose(gas,tangent);
      gl.uniform1i(uniform('photo'),0);gl.uniform1i(uniform('turbulence'),1);
      gl.uniform1i(uniform('shape'),field.shape);
      gl.uniform2f(uniform('halfSize'),field.halfWidth,field.halfHeight);
      gl.uniform2f(uniform('slope'),...field.slope);
      gl.uniform1f(uniform('gain'),gain*1.09);
      gl.disable(gl.BLEND);gl.drawArrays(gl.TRIANGLES,0,3);
      if(field.vertices.length){
        pose(members,1);
        gl.uniform2f(gl.getUniformLocation(members,'size'),canvas.width,canvas.height);
        gl.uniform1f(gl.getUniformLocation(members,'focal'),canvas.width/(2*tangent));
        gl.uniform1f(gl.getUniformLocation(members,'gain'),gain*(field.shape===4?2.7:field.shape===3?1.4:field.shape===1?.53:.74));
        gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
        gl.drawArrays(gl.POINTS,0,field.vertices.length/VOLUME_STRIDE);
      }
      ctx.save();ctx.globalCompositeOperation='screen';ctx.drawImage(canvas,0,0,width,height);ctx.restore();
      return true;
    },
    dispose(){
      gl.deleteBuffer(buffer);gl.deleteTexture(photo);gl.deleteTexture(turbulence);
      gl.deleteProgram(sun);gl.deleteProgram(members);gl.deleteProgram(gas);
    },
  };
}
