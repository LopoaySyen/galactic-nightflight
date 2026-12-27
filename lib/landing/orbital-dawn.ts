/** Art direction for the title screen only. The observatory has its own sky model. */
export const dawnVertex = `#version 300 es
  const vec2 corners[3] = vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));
  void main() { gl_Position = vec4(corners[gl_VertexID],0.,1.); }
`;

export const dawnFragment = `#version 300 es
precision highp float;
uniform sampler2D panorama, grain;
uniform vec2 viewport, drift;
uniform float seconds, travel;
out vec4 colour;

// Interpolated noise with a different orientation on each octave. Texture
// derivatives filter the high frequencies at the curved limb.
float clouds(vec2 p) {
  float v=0., amplitude=.52;
  for(int i=0;i<7;i++) {
    v+=amplitude*texture(grain,p).r;
    p=mat2(1.72,1.26,-1.26,1.72)*p;
    amplitude*=.52;
  }
  return v;
}

void main() {
  vec2 uv=gl_FragCoord.xy/viewport;
  float aspect=viewport.x/viewport.y;
  float portrait=1.-smoothstep(.65,1.25,aspect);
  vec2 metric=vec2(aspect,1.);
  vec2 focus=mix(vec2(.714,.58),vec2(.78,.53),portrait);
  vec2 offset=(uv-focus)*metric+drift*.04;
  float incline=mix(.49,.92,portrait);
  vec2 axis=vec2(cos(incline),sin(incline));
  vec2 ray=vec2(dot(offset,axis),dot(offset,vec2(-axis.y,axis.x)));
  vec2 sampleUv=vec2(.496,.501)+ray*vec2(1.,-2.) /
    (max(2.15,aspect*2.08)*(1.+travel*.72));
  vec3 sky=texture(panorama,clamp(sampleUv,.001,.999)).rgb;
  float fade=1.-smoothstep(.40,.5,abs(sampleUv.y-.5));
  float light=dot(sky,vec3(.25,.65,.1));
  vec3 base=vec3(.009,.021,.054)+vec3(.014,.035,.062)*uv.y;
  vec3 starlight=mix(vec3(.44,.76,1.34),vec3(1.28,1.03,.90),smoothstep(.18,.61,light));
  sky=base+fade*(sky*starlight*1.15+vec3(.028,.048,.095)*exp(-abs(ray.y)*4.));

  // A moving observer above the night side of an imagined ocean world.
  float radius=max(.85,aspect*1.24);
  vec2 center=vec2(.925*aspect, .285+.04*portrait-radius)-drift*.085;
  center.y-=travel*.65;
  vec2 p=uv*metric-center;
  float h=length(p)-radius;
  vec2 sunRay=normalize(vec2(-.235*aspect,sqrt(radius*radius-pow(.235*aspect,2.))));
  vec2 toSun=p-sunRay*radius;
  float d=length(toSun);
  float dawn=exp(-d*5.);
  vec3 scatter=mix(vec3(.12,.47,1.),vec3(1.,.54,.22),dawn*dawn);
  if(h<0.) {
    vec2 n=p/radius;
    float z=sqrt(max(0.,1.-dot(n,n)));
    vec2 surface=vec2(atan(n.x,n.y)+seconds*.00052,z);
    vec2 flow=surface*vec2(.115,.18);
    vec2 curl=texture(grain,flow*.28).rg-.5;
    float bands=clouds(flow+.007*curl);
    float ice=smoothstep(.43,.74,bands)*(.42+.58*clouds(flow*2.9));
    float sunward=max(.0,dot(vec3(n,z),normalize(vec3(sunRay,-3.))));
    float shine=exp(-z*6.)*(.22+1.7*dawn)+sunward*.64;
    vec3 ocean=vec3(.005,.013,.036)+vec3(.006,.027,.069)*(1.-z);
    vec3 mist=mix(vec3(.18,.45,.85),vec3(1.,.78,.55),dawn);
    sky=ocean+mist*(ice*(.13+.84*shine)+shine*.28);
  }
  sky+=scatter*(.47*exp(-abs(h)*145.)+.14*exp(-abs(h)*32.))*(.50+1.35*dawn);
  sky+=vec3(.56,.80,1.)*exp(-abs(h)*630.)*(.22+1.45*dawn);
  vec3 sun=vec3(1.,.57,.24)*(.17*exp(-d*8.)+.59*exp(-d*30.));
  sun+=vec3(1.,.85,.63)*(2.25*exp(-d*118.)+.33*exp(-abs(toSun.y)*510.-abs(toSun.x)*7.));
  sky+=sun;
  // A little dither prevents banding in the dark scattering gradient.
  sky+=(texelFetch(grain,ivec2(gl_FragCoord.xy)%256,0).r-.5)/255.;
  colour=vec4(sky,1.-smoothstep(.05,.8,travel));
}`;
