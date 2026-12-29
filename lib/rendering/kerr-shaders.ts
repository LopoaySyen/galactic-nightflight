import {kerrRayGlsl} from '../physics/kerr.ts';
import { lensStarGlsl } from './lens-stars.ts';

export const kerrVertex=`#version 300 es
in vec2 position;out vec2 uv;void main(){uv=position*.5+.5;gl_Position=vec4(position,0.0,1.0);}`;

export const kerrGeometryFragment=`#version 300 es
precision highp float;
in vec2 uv;
layout(location=0)out vec4 hit0;layout(location=1)out vec4 hit1;layout(location=2)out vec4 hit2;layout(location=3)out vec4 escapeRay;
uniform vec3 forward,cameraRight,cameraUp,observer;
uniform vec2 tangentFov;
uniform float spin,innerRadius;
uniform bool traceDisc,ambient;
uniform mat3 worldFromDisc;
${kerrRayGlsl}
void main(){
  hit0=vec4(0.0);hit1=vec4(0.0);hit2=vec4(0.0);escapeRay=vec4(0.0);
  vec2 p=uv*2.0-1.0;
  vec3 direction=normalize(forward+cameraRight*p.x*tangentFov.x+cameraUp*p.y*tangentFov.y);
  // Keep the ordinary sky around an in-world lens. Feather outside the disc.
  float impact=length(cross(observer,direction));
  float coverage=ambient?(1.0-smoothstep(86.0,128.0,impact))*smoothstep(0.0,0.19,-dot(direction,normalize(observer))):1.0;
  if(ambient && (dot(direction,observer)>=0.0 || coverage<=0.0)){
    escapeRay.w=-1.0;return;
  }
  float a=spin,r=length(observer),z=observer.z/r,sine=max(1e-6,length(observer.xy)/r);
  vec2 axis=dot(observer.xy,observer.xy)>0.0 ? normalize(observer.xy) : vec2(1.0,0.0);
  vec3 radial=observer/r,thetaBasis=vec3(z*axis,-sine),phiBasis=vec3(-axis.y,axis.x,0.0);
  float nr=dot(direction,radial),nt=dot(direction,thetaBasis),np=dot(direction,phiBasis);
  float delta=r*r-2.0*r+a*a,sigma=r*r+a*a*z*z,A=(r*r+a*a)*(r*r+a*a)-a*a*delta*sine*sine;
  float lapse=sqrt(sigma*delta/A),drag=2.0*a*r/A,Lraw=-sqrt(A/sigma)*sine*np,E=lapse+drag*Lraw;
  float L=Lraw/E,pt=-nt*sqrt(sigma)/E,Q=pt*pt+z*z*(L*L/(sine*sine)-a*a),B=sqrt(max(.01,Q+L*L+a*a));
  vec4 y=vec4(1.0/r,-nr*sqrt(delta*sigma)/(E*r*r*B),z,sine*pt/B);
  Orbit o=coefficients(a,L,Q,B);
  float phi=atan(axis.y,axis.x)+phaseAt(y,o);
  float captureU=.999/(1.0+sqrt(1.0-a*a)),escapeU=1.0/max(2000.0,r*2.0);
  int hits=0;
  for(int i=0;i<720;i++){
    if(y.x>=captureU)break;
    if(y.x<escapeU&&y.y<0.0){
      // Tangent scaled by u² to avoid large coordinates at the far boundary.
      phi-=phaseAt(y,o);
      float s=sqrt(max(1e-9,1.0-y.z*y.z));
      float dz=y.w*y.x-y.z*y.y, dxy=-y.y*s-y.z*y.w*y.x/s;
      float dphi=-(L/max(1e-12,1.0-y.z*y.z)+a*y.x*(2.0-a*L*y.x)/(1.0-y.x*(2.0-a*a*y.x)))/B;
      vec2 axisFar=vec2(cos(phi),sin(phi));
      escapeRay=vec4(worldFromDisc*normalize(vec3(dxy*axisFar+s*y.x*dphi*vec2(-axisFar.y,axisFar.x),dz)),1.0+coverage);
      break;
    }
    float h=min(y.x>.18?.025:.065,.16*max(y.x,.0003)/max(abs(y.y),1e-9));
    float oldPhi=phi;vec4 old=y;
    advanceRay(y,phi,h,o);
    if(traceDisc && old.z*y.z<=0.0 && old.z!=y.z && old.z!=0.0 && hits<3){
      float f=old.z/(old.z-y.z);
      f=clamp(f-cubic(old.z,y.z,h*old.w,h*y.w,f)/(y.z-old.z),0.0,1.0);
      float u=cubic(old.x,y.x,h*old.y,h*y.y,f);
      if(u>1.0/80.0&&u<1.0/innerRadius){
        float radius=1.0/u, r32=radius*sqrt(radius);
        float g=r32*sqrt(1.0-3.0*u+2.0*a/r32)/(E*(r32+a-L));
        float az=cubic(oldPhi,phi,h*phiSlope(old,o),h*phiSlope(y,o),f)+sign(L)*sign(y.z-old.z)*.5*PI;
        vec4 hit=vec4(radius,cos(az),g,sin(az));
        if(hits==0)hit0=hit;else if(hits==1)hit1=hit;else hit2=hit;
        hits++;
        // The opaque part of the disc blocks all more distant images.
        if(radius<=44.0)break;
      }
    }
  }
}`;
export const kerrDisplayFragment=`#version 300 es
precision highp float;
in vec2 uv;out vec4 colour;
uniform highp sampler2D hit0,hit1,hit2,escapeRay,discTemperature,thermal,sky,flow;
uniform float innerRadius,spin,phase,exposure,backgroundExposure,bolometric,artistic;
uniform bool showGrid,ambient;
${lensStarGlsl}
float unpack16(vec4 v){return (v.r*256.0+v.g)/257.0;}
vec3 spectrum(float temperature){
  float x=(clamp((log(max(100.0,temperature))/log(10.0)-2.0)/5.0,0.0,1.0)*1023.0+.5)/1024.0;
  return exp2(vec3(unpack16(texture(thermal,vec2(x,1.0/6.0))),unpack16(texture(thermal,vec2(x,.5))),unpack16(texture(thermal,vec2(x,5.0/6.0))))*160.0-80.0);
}
float temperatureAt(float r) {
  float q=clamp((r-innerRadius)/(80.0-innerRadius),0.0,1.0)*1023.0;
  int i=min(1022,int(q));
  return mix(texelFetch(discTemperature,ivec2(i,0),0).r,texelFetch(discTemperature,ivec2(i+1,0),0).r,q-float(i));
}
float eddies(float angle,float lr,float time,float rate){
  vec2 st=vec2((angle-time*rate+.85*lr)/6.28318530718,lr/log(80.0));
  vec2 dx=dFdx(st),dy=dFdy(st);
  dx.x-=round(dx.x);dy.x-=round(dy.x);
  return textureGrad(flow,st,dx,dy).r;
}
vec3 glowingGas(vec4 hit,float total) {
  float r=hit.x, g=hit.z, azimuth=atan(hit.w,hit.y), lr=log(r);
  // Fade between co-moving samples before their orbital shear diverges.
  float rate=1.0/(r*sqrt(r)+spin), t=fract(phase/192.0);
  float a=eddies(azimuth,lr,(t-.5)*192.0,rate);
  float b=eddies(azimuth,lr,(fract(t+.5)-.5)*192.0,rate);
  float cloud=mix(b,a,smoothstep(0.0,.5,min(t,1.0-t)));
  float density=exp2(5.6*(cloud-.5));
  float heat=clamp(.56 + .65*log(g) + .31*log(7.0/r) + .28*(cloud-.5),0.0,1.0);
  vec3 tint=mix(vec3(1.0,.116,.021),vec3(1.0,.55,.21),smoothstep(.0,.56,heat));
  tint=mix(tint,vec3(.89,.95,1.0),smoothstep(.51,.97,heat));
  float power=total*exp2(exposure)*density*6.7;
  // A soft shoulder preserves the approaching arc and the fainter counter-image.
  return 1.0-inversesqrt(1.0+2.0*power*tint);
}
void main(){
  vec4 escaped=texture(escapeRay,uv);
  if(escaped.w<0.0){colour=vec4(0.0);return;}
  vec3 result=vec3(0.0);float transmission=1.0;
  vec3 ray=escaped.w>.5?normalize(escaped.xyz):vec3(1,0,0);
  vec2 skyUv=vec2(atan(ray.y,ray.x)/6.283185307179586+.5,.5-asin(clamp(ray.z,-1.0,1.0))/3.141592653589793);
  vec2 dx=dFdx(skyUv),dy=dFdy(skyUv);
  dx.x-=round(dx.x);dy.x-=round(dy.x);
  for(int i=0;i<3;i++){
    vec4 hit=i==0?texture(hit0,uv):i==1?texture(hit1,uv):texture(hit2,uv);
    if(hit.x<=0.0)break;
    float r=hit.x,g=hit.z,opacity=artistic>.5?1.0-smoothstep(44.0,80.0,r):1.0;
    float temperature=g*temperatureAt(r);
    float total=5.670374419e-8*pow(temperature,4.0)/3.141592653589793/1e10;
    vec3 mapped;
    if(artistic>.5) mapped=glowingGas(hit,total);
    else {
      vec3 optical=spectrum(temperature);
      vec3 radiance=bolometric>.5?optical/max(max(optical.r,optical.g),max(optical.b,1e-20))*total:optical;
      mapped=vec3(1.0)-exp(-radiance*exp2(exposure));
    }
    result+=transmission*opacity*mapped;transmission*=1.0-opacity;
    if(transmission<=0.0)break;
  }
  if(escaped.w>.5&&transmission>0.0){
    // The initial 1x1 placeholder has no local sky yet. Retain the
    // existing sky outside the disc until the lensed background arrives.
    if(ambient && textureSize(sky,0).x==1){
      float opacity=1.0-transmission;
      vec3 disc=result/max(opacity,1e-6);
      colour=vec4(pow(clamp(disc,0.0,1.0),vec3(1.0/2.2)),opacity*(escaped.w-1.0));
      return;
    }
    vec3 background=pow(texture(sky,skyUv).rgb,vec3(2.2))*exp2(backgroundExposure);
    background+=pow(lensStars(skyUv,dx,dy),vec3(2.2));
    if(showGrid){
      // A ten-degree grid on the *source* sphere, not a reticle in front of the lens.
      vec2 grid=vec2(36.0,18.0),f=abs(fract(skyUv*grid+.5)-.5);
      vec2 span=max(vec2(.00001),grid*(abs(dx)+abs(dy)));
      vec2 alpha=(1.0-smoothstep(.16,.96,f/span))*(1.0-smoothstep(.18,.7,span));
      background+=max(alpha.x,alpha.y)*vec3(.11,.23,.31);
    }
    result+=transmission*background;
  }
  colour=vec4(pow(clamp(result,0.0,1.0),vec3(1.0/2.2)),escaped.w>.5?escaped.w-1.0:1.0);
}`;
