// Illustrative turbulent emissivity in azimuth and log radius. The same
// periodic field is sampled by both renderers, independently of the ray
// integrator. Its mip chain filters filaments at grazing incidence.
export const DISC_WIDTH = 1024;
export const DISC_HEIGHT = 512;
let material:Uint8Array<ArrayBuffer> | undefined;

function noisePlane(columns:number,rows:number,seed:number) {
  const values=new Float32Array(columns*(rows+1));
  let state=seed;
  for(let i=0;i<values.length;i++){
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    values[i]=state/4294967296-.5;
  }
  return (u:number,v:number)=>{
    const x=(u-Math.floor(u))*columns, y=Math.min(rows-.00001,Math.max(0,v*rows));
    const left=Math.floor(x),right=left+1===columns?0:left+1,j=Math.floor(y)*columns;
    const tx=x-left,ty=y-Math.floor(y),a=tx*tx*(3-2*tx),b=ty*ty*(3-2*ty);
    return (1-b)*(values[j+left]*(1-a)+values[j+right]*a)
      +b*(values[j+columns+left]*(1-a)+values[j+columns+right]*a);
  };
}

export function discMaterial(){
  if(material)return material;
  const data=new Uint8Array(DISC_WIDTH*DISC_HEIGHT);
  const eddy=noisePlane(9,14,857), swirl=noisePlane(23,47,912);
  const body=noisePlane(16,31,345),stream=noisePlane(34,116,2023);
  const braid=noisePlane(80,248,734),grain=noisePlane(211,415,1001);
  for(let j=0;j<DISC_HEIGHT;j++)for(let i=0;i<DISC_WIDTH;i++){
    const u=(i+.5)/DISC_WIDTH, v=(j+.5)/DISC_HEIGHT;
    const a=eddy(u,v), b=swirl(u+.08*a,v-.04*a);
    const x=u+.06*a+.015*b, y=v+.038*a+.013*b;
    const strands=stream(x,y);
    const detail=braid(x+.025*strands,y+.004*strands);
    const density=.5+.20*a+.38*body(x,y)+.46*strands+.35*detail+.21*grain(x,y);
    data[j*DISC_WIDTH+i]=Math.min(255,Math.max(0,Math.round(255*density)));
  }
  return material=data;
}

export function discSample(field:Uint8Array,radius:number,angle:number){
  const lr=Math.log(radius);
  const u=(angle+lr*.85)/(2*Math.PI),v=lr/Math.log(80);
  const x=(u-Math.floor(u))*DISC_WIDTH-.5;
  const y=Math.min(DISC_HEIGHT-1.001,Math.max(0,v*DISC_HEIGHT-.5));
  const i=Math.floor(x),a=i&(DISC_WIDTH-1),b=(i+1)&(DISC_WIDTH-1),j=Math.floor(y)*DISC_WIDTH;
  const dx=x-i,dy=y-Math.floor(y);
  return ((field[j+a]*(1-dx)+field[j+b]*dx)*(1-dy)
    +(field[j+DISC_WIDTH+a]*(1-dx)+field[j+DISC_WIDTH+b]*dx)*dy)/255;
}
