import { discMaterial, DISC_WIDTH, DISC_HEIGHT } from './disc-material.ts';
import { LENS_COLS, LENS_ROWS } from './lens-stars.ts';
import type {CompactObject} from './compact-object-catalog.ts';
import {dotProduct,type Vector3} from '../physics/vector.ts';
import type {ViewCamera} from './contracts.ts';
import {createCameraBasis} from './projection.ts';
import {lensView,SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS} from '../physics/gravitational-lensing.ts';
import {RAY_MAX_IMPACT,thermalSpectrumTexture} from '../physics/schwarzschild.ts';
import {kerrDiscProfile,kerrIsco} from '../physics/kerr.ts';
import {kerrVertex,kerrGeometryFragment,kerrDisplayFragment} from './kerr-shaders.ts';
import {discFrame,toDisc} from './disc-frame.ts';
import type {LocalOffset} from './space-flight.ts';

/** Inputs shared by the WebGL tracer and the C++ fallback. */
export interface CompactFrame {
  object: CompactObject;
  observer: Vector3;
  camera: ViewCamera;
  width: number;
  height: number;
  exposure: number;
  ratio: number;
  bolometric: boolean;
  artistic: boolean;
  backgroundExposure: number;
  relativeOffset?: Vector3;
  showDisc: boolean;
  preview: boolean;
  grid: boolean;
  ambient?:boolean;
  starGain?:number;
  flowSeconds?:number;
}

export interface CompactRenderer {
  software?:boolean;
  setSky(pixels:Uint8ClampedArray,width:number,height:number):void;
  setStars(data:Uint16Array<ArrayBuffer>):void;
  render(frame:CompactFrame|null):boolean;
  animateDisc(seconds:number):void;
  sourceDirectionAtPixel(xFraction:number,yFraction:number):Vector3|null;
  dispose():void;
}
export function nearestResolvedCompact(objects:readonly CompactObject[],observer:Vector3,camera:ViewCamera,width:number,height:number,local?:LocalOffset){
  let best:CompactObject|undefined, strength=0;
  const basis=createCameraBasis(camera);
  const focal=.5*width/Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);
  for(const object of objects){
    const lens=lensView(object,observer,local?.id===object.id?local.offset:undefined);if(!lens)continue;
    const radius=2/lens.strength,front=dotProduct(lens.direction,basis.forward);
    if(radius<41 || radius>=1e6 || lens.strength<=strength)continue;
    // The luminous disc becomes resolvable before its much smaller shadow.
    if(focal*40/radius < 1.5*front)continue;
    // A resolvable shadow outside the frame must not replace the current
    // photograph. Keep the whole disc and bent edge rays near the border.
    // Clip the sphere against the four frustum planes in camera space.
    // At close range an edge can remain in frame after its centre passes us.
    const margin=Math.min(1,RAY_MAX_IMPACT/radius);
    if(front<=-margin || front<=-Math.sin(Math.atan(Math.hypot(width,height)/2/focal)))continue;
    const dx=Math.abs(dotProduct(lens.direction,basis.right))*focal-front*width/2;
    const dy=Math.abs(dotProduct(lens.direction,basis.up))*focal-front*height/2;
    if(dx <= margin*Math.hypot(focal,width/2) && dy <= margin*Math.hypot(focal,height/2)){
      best=object;strength=lens.strength;
    }
  }
  return best;
}
export function createCompactGpuRenderer(canvas:HTMLCanvasElement):CompactRenderer|null{
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:false});
  if(!gl||!gl.getExtension('EXT_color_buffer_float'))return null;
  const program=(fragment:string)=>{
    const p=gl.createProgram()!;
    for(const [type,source] of [[gl.VERTEX_SHADER,kerrVertex],[gl.FRAGMENT_SHADER,fragment]] as const){
      const s=gl.createShader(type)!;gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(`Kerr shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(`Kerr program: ${gl.getProgramInfoLog(p)}`);return p;
  };
  let geometry,display;
  try { geometry=program(kerrGeometryFragment);display=program(kerrDisplayFragment); }
  catch(error) { console.warn(error);return null; }
  const buffer=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const bindProgram=(p:WebGLProgram)=>{gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);const a=gl.getAttribLocation(p,'position');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);};
  const gu=Object.fromEntries(['forward','cameraRight','cameraUp','observer','tangentFov','spin','innerRadius','traceDisc','worldFromDisc','ambient'].map(n=>[n,gl.getUniformLocation(geometry,n)]));
  const names=['hit0','hit1','hit2','escapeRay','discTemperature','thermal','sky','stars','flow'];
  const du=Object.fromEntries([...names,'showGrid','ambient','pixelSolidAngle','innerRadius','spin','phase','exposure','backgroundExposure','bolometric','artistic','starGain'].map(n=>[n,gl.getUniformLocation(display,n)]));
  const textures=names.map((_,i)=>{
    const texture=gl.createTexture()!;gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    // Float ray records must never be blended across an image/occlusion boundary.
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,i<5||i===7?gl.NEAREST:gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,i<5||i===7?gl.NEAREST:gl.LINEAR);return texture;
  });
  const bind=(i:number)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);};
  const upload=(i:number,w:number,h:number,data:Uint8Array|Uint8ClampedArray)=>{bind(i);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data);};
  upload(5,1024,3,thermalSpectrumTexture());upload(6,1,1,new Uint8Array([0,0,0,255]));
  bind(6);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  bind(7);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16UI,1,1,0,gl.RGBA_INTEGER,gl.UNSIGNED_SHORT,new Uint16Array(4));
  bind(8);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,DISC_WIDTH,DISC_HEIGHT,0,gl.RED,gl.UNSIGNED_BYTE,discMaterial());
  gl.generateMipmap(gl.TEXTURE_2D);
  const framebuffer=gl.createFramebuffer()!;
  let mapWidth=0,mapHeight=0,geometryKey='',profileKey='',phase=0,spin=.7,active=false,art=false;
  const draw=()=>{if(!active||gl.isContextLost())return;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);bindProgram(display);gl.uniform1f(du.phase,phase);for(let i=0;i<names.length;i++){bind(i);gl.uniform1i(du[names[i]],i);}gl.drawArrays(gl.TRIANGLES,0,6);};
  return {
    setSky(pixels,width,height){upload(6,width,height,pixels);},
    setStars(source){
      bind(7);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16UI,LENS_COLS,LENS_ROWS,0,gl.RGBA_INTEGER,gl.UNSIGNED_SHORT,source);
    },
    render(frame){
      active=!!frame&&!gl.isContextLost();
      // The hidden canvas is composited only when active. Leave the last
      // geometry intact so re-opening a stationary view can reuse it.
      if(!frame||!active)return false;
      const {object,observer,camera,exposure,ratio,bolometric,artistic,backgroundExposure,
        relativeOffset,showDisc,preview,grid}=frame;
      let {width,height}=frame;
      art=artistic;
      const scale=Math.min(1,(preview?960:1600)/width,Math.sqrt((preview?420000:1500000)/(width*height)));
      width=Math.max(1,Math.round(width*scale)); height=Math.max(1,Math.round(height*scale));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      spin=object.spin;
      if(art && frame.flowSeconds)phase+=frame.flowSeconds*2*Math.PI*(10**1.5+spin)/30;
      const unit=SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS*object.massSolar/2;
      const offset=relativeOffset??{x:observer.x-object.positionParsec.x,y:observer.y-object.positionParsec.y,z:observer.z-object.positionParsec.z};
      const axes=discFrame(object);
      const relative=toDisc(axes,{x:offset.x/unit,y:offset.y/unit,z:offset.z/unit});
      const world=createCameraBasis(camera),mw=width,mh=height;
      const basis={forward:toDisc(axes,world.forward),right:toDisc(axes,world.right),up:toDisc(axes,world.up)};
      // Subpixel galactic coordinate roundoff must not retrace a stationary follow camera.
      const key=JSON.stringify([object.id,frame.ambient,Object.values(relative).map(v=>v.toPrecision(7)),basis,camera.horizontalFieldOfViewDegrees,spin,mw,mh,showDisc]);
      if(key!==geometryKey){
        gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
        if(mw!==mapWidth||mh!==mapHeight){
          mapWidth=mw;mapHeight=mh;
          for(let i=0;i<4;i++){bind(i);gl.texImage2D(gl.TEXTURE_2D,0,i<3?gl.RGBA16F:gl.RGBA32F,mw,mh,0,gl.RGBA,i<3?gl.HALF_FLOAT:gl.FLOAT,null);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,textures[i],0);}
          gl.drawBuffers([0,1,2,3].map(i=>gl.COLOR_ATTACHMENT0+i));
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){active=false;return false;}
        }
        bindProgram(geometry);gl.uniform1i(gu.traceDisc,showDisc?1:0);gl.viewport(0,0,mw,mh);
        gl.uniform1i(gu.ambient,frame.ambient?1:0);
        gl.uniformMatrix3fv(gu.worldFromDisc,false,[axes.x.x,axes.x.y,axes.x.z,axes.y.x,axes.y.y,axes.y.z,axes.z.x,axes.z.y,axes.z.z]);
        for(const [name,v] of [['forward',basis.forward],['cameraRight',basis.right],['cameraUp',basis.up],['observer',relative]] as const)gl.uniform3f(gu[name],v.x,v.y,v.z);
        const tangent=Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360);gl.uniform2f(gu.tangentFov,tangent,tangent*height/width);gl.uniform1f(gu.spin,spin);gl.uniform1f(gu.innerRadius,kerrIsco(spin));
        gl.drawArrays(gl.TRIANGLES,0,6);geometryKey=key;
      }
      const pk=[object.massSolar,spin,ratio].join('|');
      if(pk!==profileKey){const p=kerrDiscProfile(object.massSolar,spin,ratio);bind(4);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,1024,1,0,gl.RGBA,gl.FLOAT,p.temperatures);profileKey=pk;}
      bindProgram(display);gl.uniform1f(du.starGain,frame.starGain??1);
      gl.uniform1i(du.ambient,frame.ambient?1:0);
      gl.uniform1i(du.showGrid,grid?1:0);gl.uniform1f(du.pixelSolidAngle,(2*Math.tan(camera.horizontalFieldOfViewDegrees*Math.PI/360)/width)**2);gl.uniform1f(du.innerRadius,kerrIsco(spin));gl.uniform1f(du.spin,spin);gl.uniform1f(du.exposure,exposure);gl.uniform1f(du.backgroundExposure,backgroundExposure);gl.uniform1f(du.bolometric,bolometric?1:0);gl.uniform1f(du.artistic,artistic?1:0);draw();return true;
    },
    // One display orbit at 10 GM/c² takes 30 seconds; physical periods are shown in the UI.
    animateDisc(seconds){if(active&&art){phase+=seconds*2*Math.PI*(10**1.5+spin)/30;draw();}},
    sourceDirectionAtPixel(x,y){
      if(!active)return null;
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      const pixel=new Float32Array(4),px=Math.min(mapWidth-1,Math.max(0,Math.floor(x*mapWidth))),py=Math.min(mapHeight-1,Math.max(0,Math.floor((1-y)*mapHeight)));
      let transmission=1;
      for(let i=0;i<3;i++){gl.readBuffer(gl.COLOR_ATTACHMENT0+i);gl.readPixels(px,py,1,1,gl.RGBA,gl.FLOAT,pixel);if(pixel[0]>0){const t=Math.max(0,Math.min(1,(pixel[0]-44)/36));transmission*=art?t*t*(3-2*t):0;}}
      gl.readBuffer(gl.COLOR_ATTACHMENT3);gl.readPixels(px,py,1,1,gl.RGBA,gl.FLOAT,pixel);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return pixel[3]>.5&&transmission>.15?{x:pixel[0],y:pixel[1],z:pixel[2]}:null;
    },
    dispose(){textures.forEach(t=>gl.deleteTexture(t));gl.deleteBuffer(buffer);gl.deleteFramebuffer(framebuffer);gl.deleteProgram(geometry);gl.deleteProgram(display);}
  };
}
