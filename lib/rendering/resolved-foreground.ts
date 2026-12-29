import type {ObservationMode} from './contracts.ts';
import type {Vector3} from '../physics/vector.ts';
import {PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND} from '../physics/kinematics.ts';
import {cloudLatticeValue, extinctionRatio, sampleGalacticDustDensity, sampleGalacticStellarAndDustField,
  VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE} from './galaxy-radiance.ts';
import {benchmarkLinearRgbFromTemperature} from './spectrum.ts';
import {SOLAR_ORIGIN, STAR_STRIDE, writeStarVertex} from './stellar-buffer.ts';
import { CENTRAL_BLACK_HOLE_MASS, GRAVITATIONAL_CONSTANT_PC } from '../physics/galactic-gravity.ts';
import { nucleus, clusterShell, resolvedClusterShare } from './nuclear-bulge.ts';
import {bands, sphere20, smooth} from './stellar-luminosity.ts';

function localDensity(p:Vector3) {
  const f = sampleGalacticStellarAndDustField(p);
  return f.thinDiscEmissivity + f.thickDiscEmissivity + f.barBulgeEmissivity;
}
const referenceDensity = localDensity(SOLAR_ORIGIN);

// Cache nodes of the same dust field on a fixed 16 pc lattice for the short,
// overlapping foreground rays. Linear interpolation avoids cell boundaries
// in the column when moving. The long-distance tracers keep their full rays.
const mix = (a:number,b:number,t:number) => a + t*(b-a);

class NearbyDust {
  private side: number;
  private spacing: number;
  private grid: Float32Array;
  constructor(spacing: number, radius: number) {
    this.spacing = spacing;
    this.side = 2 * Math.ceil(radius / spacing) + 2;
    this.grid = new Float32Array(this.side ** 3).fill(-1);
  }
  private x = NaN;
  private y = NaN;
  private z = NaN;

  move(p:Vector3) {
    const {spacing, side} = this;
    const x = Math.floor(p.x / spacing) - side/2 + 1;
    const y = Math.floor(p.y / spacing) - side/2 + 1;
    const z = Math.floor(p.z / spacing) - side/2 + 1;
    if (this.x === x && this.y === y && this.z === z) return;
    this.x = x; this.y = y; this.z = z;
    this.grid.fill(-1);
  }

  private node(i:number) {
    if (this.grid[i] < 0) {
      const {spacing, side} = this, plane = side * side;
      this.grid[i] = sampleGalacticDustDensity({
        x:(this.x + i % side) * spacing,
        y:(this.y + Math.floor(i / side) % side) * spacing,
        z:(this.z + Math.floor(i / plane)) * spacing,
      });
    }
    return this.grid[i];
  }

  private layer(i:number, fx:number, fy:number) {
    const side = this.side;
    return mix(mix(this.node(i), this.node(i+1), fx),
      mix(this.node(i+side), this.node(i+side+1), fx), fy);
  }

  extinction(p:Vector3,dx:number,dy:number,dz:number,distance:number) {
    const {spacing, side} = this, plane = side * side;
    const steps = Math.ceil(distance / spacing);
    let column = 0;
    for (let j = 0; j < steps; j++) {
      const s = (j+.5)/steps;
      const x = (p.x+dx*s)/spacing - this.x, y = (p.y+dy*s)/spacing - this.y, z = (p.z+dz*s)/spacing - this.z;
      const i = Math.floor(x) + side * Math.floor(y) + plane * Math.floor(z);
      const fx = x - Math.floor(x), fy = y - Math.floor(y);
      column += mix(this.layer(i,fx,fy), this.layer(i+plane,fx,fy), z - Math.floor(z));
    }
    return column * distance / steps * VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE;
  }
}

// A smooth streaming velocity for the statistical disc. Linear motion from
// the reference epoch matches the stellar vertex shader. The bounded shear
// lets us find the reference cells for a moving observer without enumerating
// a whole orbit's worth of stars. Units are km/s and pc.
const speed = 220, core = 2000, dispersion = 16;
const rotation = (x:number,y:number) => speed / Math.sqrt(core*core + x*x + y*y);
const sample = (i:number,j:number,k:number) => (1+cloudLatticeValue(i,j,k))*.5;

export class ResolvedForeground {
  private dust = new NearbyDust(16, bands[0][4]);
  private nuclearDust?: NearbyDust;

  // Append to the reusable worker buffer. The cell coordinates, population,
  // colour and velocity are independent of view direction and frame number.
  append(buffer:Float32Array<ArrayBuffer>, count:number, observer:Vector3, years:number, mode:ObservationMode="camera",preview=false) {
    const ratio = extinctionRatio(mode);
    const dt = years * PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND;
    let x = observer.x, y = observer.y;
    for (let i=0; i<5; i++) {
      const angle = dt * rotation(x,y);
      [x,y] = [observer.x-y*angle, observer.y+x*angle];
    }
    const z = observer.z;
    this.dust.move(observer);
    for (const [mv,number,mainFraction,temperature,radius] of bands) {
      const size = radius/3;
      // Lipschitz bound on the streaming field (speed/core), plus the
      // maximum peculiar displacement and the sub-pc inversion residual.
      const reach = (radius + Math.sqrt(3)*dispersion*Math.abs(dt) + .02) / (1 - Math.abs(dt)*speed/core);
      const border = reach + Math.sqrt(3)*size/2;
      const perCell = number * size**3 / sphere20 / referenceDensity;
      for (let a=Math.floor((x-reach)/size); a<=Math.floor((x+reach)/size); a++)
      for (let b=Math.floor((y-reach)/size); b<=Math.floor((y+reach)/size); b++)
      for (let c=Math.floor((z-reach)/size); c<=Math.floor((z+reach)/size); c++) {
        const mid = {x:(a+.5)*size,y:(b+.5)*size,z:(c+.5)*size};
        if ((mid.x-x)**2+(mid.y-y)**2+(mid.z-z)**2 > border**2) continue;
        const key = c*8192 + (mv+1)*1048576;
        const n = Math.floor(perCell * localDensity(mid) + sample(a,b,key));
        // During rapid transit keep a bounded, nested subset of each world
        // cell. The central bulge can otherwise outrun the worker for seconds.
        const visible=preview?Math.min(n,18):n;
        for (let i=0; i<visible; i++) {
          const h = key + 11*i;
          const px = (a+sample(a,b,h+1))*size;
          const py = (b+sample(a,b,h+2))*size;
          const pz = (c+sample(a,b,h+3))*size;
          const omega = rotation(px,py);
          const vx = omega*py + dispersion*cloudLatticeValue(a,b,h+4);
          const vy = -omega*px + dispersion*cloudLatticeValue(a,b,h+5);
          const vz = dispersion*cloudLatticeValue(a,b,h+6);
          const dx = px+vx*dt-observer.x, dy = py+vy*dt-observer.y, dz = pz+vz*dt-z;
          const d2 = dx*dx+dy*dy+dz*dz;
          if (d2 >= radius*radius || d2 < 1e-16) continue;
          const d = Math.sqrt(d2);
          // Reserve the local survey volume for the real catalogue. Both
          // transitions act on flux, so no stars pop at a cell or shell edge.
          const reference = Math.sqrt((px-SOLAR_ORIGIN.x)**2+py*py+pz*pz);
          const weight = smooth((reference-radius)/(.15*radius)) * smooth((radius-d)/(.25*radius));
          if (!weight) continue;
          const absolute = mv + sample(a,b,h+7)-.5 - 2.5*Math.log10(weight);
          const extinction = ratio * this.dust.extinction(observer,dx,dy,dz,d);
          if (absolute + extinction + 5*Math.log10(d/10) > 13.4) continue;
          const giant = sample(a,b,h+8) > mainFraction;
          const kelvin = (giant ? 4750 : temperature) + 500*cloudLatticeValue(a,b,h+9);
          const rgb = benchmarkLinearRgbFromTemperature(Math.round(kelvin/50)*50);
          const red = rgb[0]*(1+.32*extinction/6), green = rgb[1]*(1-.08*extinction/6);
          const blue = rgb[2]*(1-.58*extinction/6);
          const norm = Math.max(red, green, blue);
          if ((count+1)*STAR_STRIDE > buffer.length) {
            const next = new Float32Array(buffer.length + 32768*STAR_STRIDE);
            next.set(buffer);
            buffer = next;
          }
          writeStarVertex(buffer, count++, sample(a,b,h+10)*2*Math.PI,
            {x:px+vx*dt,y:py+vy*dt,z:pz+vz*dt}, observer, {x:vx,y:vy,z:vz},
            absolute+extinction,[red/norm,green/norm,blue/norm]);
        }
      }
    }
    if (Math.hypot(observer.x, observer.y, observer.z) < clusterShell.radius + clusterShell.far) {
      const dust = this.nuclearDust ??= new NearbyDust(3, clusterShell.far);
      dust.move(observer);
      if (buffer.length < (count + clusterSamples) * STAR_STRIDE) {
        const next = new Float32Array((count + clusterSamples) * STAR_STRIDE);
        next.set(buffer.subarray(0, count*STAR_STRIDE));
        buffer = next;
      }
      count = appendCluster(buffer, count, observer, dt, ratio, dust,preview?4:1);
    }
    return {buffer,count};
  }
}

// A fixed sample of the Plummer component. No camera-relative particles.
// Circular motion in the spherically averaged potential preserves the radial
// distribution at long times. Flatten the sample along z after rotation.
const clusterSamples = 49_152;
function appendCluster(buffer: Float32Array, count: number, eye: Vector3, dt: number, ratio: number, dust: NearbyDust,stride:number) {
  const { halfLight, flattening, clusterMass } = nucleus;
  const { radius, far } = clusterShell;
  const massCut = (1 + (halfLight / radius) ** 2) ** -1.5;
  for (let i = 1; i <= clusterSamples; i+=stride) {
    const mass = (i - .5) * massCut / clusterSamples;
    const r = halfLight / Math.sqrt(mass ** (-2/3) - 1);
    const v = Math.sqrt(GRAVITATIONAL_CONSTANT_PC * (CENTRAL_BLACK_HOLE_MASS + clusterMass * mass) / r);
    const node = sample(i,1,2) * 2*Math.PI;
    const c = Math.cos(node), s = Math.sin(node);
    const mu = cloudLatticeValue(i,2,3), sinTilt = Math.sqrt(1 - mu*mu);
    const phase = sample(i,3,4) * 2*Math.PI + dt*v/r;
    const cos = Math.cos(phase), sin = Math.sin(phase);
    const x = r*(c*cos - s*mu*sin), y = r*(s*cos + c*mu*sin), z = r*flattening*sinTilt*sin;
    const dx = x-eye.x, dy = y-eye.y, dz = z-eye.z, d = Math.sqrt(dx*dx + dy*dy + dz*dz);
    if (d >= far || d < 1e-8) continue;
    const rank = sample(i,4,5), giant = rank < .025;
    const mv = giant ? -1 + 135*rank : 3.1 + 7.4 * Math.sqrt(rank);
    const absolute = mv - 2.5 * Math.log10(resolvedClusterShare(d));
    const apparent = absolute + 5 * Math.log10(d/10);
    if (apparent > 13.4) continue;
    const extinction = ratio * dust.extinction(eye,dx,dy,dz,d);
    if (apparent + extinction > 13.4) continue;
    const kelvin = (giant ? 4500 : 8200 - 420*mv) + 580 * cloudLatticeValue(i,5,6);
    const rgb = benchmarkLinearRgbFromTemperature(Math.round(kelvin/50)*50);
    const red = rgb[0]*(1+.32*extinction/6), green = rgb[1]*(1-.08*extinction/6);
    const blue = Math.max(0,rgb[2]*(1-.58*extinction/6)), norm = Math.max(red,green,blue);
    writeStarVertex(buffer, count++, node, {x,y,z}, eye,
      {x:-v*(c*sin+s*mu*cos), y:v*(c*mu*cos-s*sin), z:v*flattening*sinTilt*cos},
      absolute+extinction, [red/norm,green/norm,blue/norm]);
  }
  return count;
}
