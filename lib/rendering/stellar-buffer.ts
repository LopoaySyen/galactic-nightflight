import type { Vector3 } from '../physics/vector.ts';
import type { PreparedGalaxyPointSource } from './galaxy-star-renderer.ts';
import { starScintillationPhase } from './stellar-scintillation.ts';

export const SOLAR_TRACERS_PATH = '/data/solar-tracers-v2.bin.gz';
export const STAR_STRIDE = 11;
export const SOLAR_ORIGIN = { x: -8277, y: 0, z: 0 } as const;
export const atSolarOrigin = (p: Vector3) => p.x === SOLAR_ORIGIN.x && p.y === 0 && p.z === 0;

// The same interleaved layout is used on disk, in the worker and in WebGL.
// Positions are relative to a double precision origin, never absolute float32.
export function writeStarVertex(data: Float32Array, i: number, id: string | number, p: Vector3,
  origin: Vector3, v: Vector3 | undefined, magnitude: number, rgb: readonly [number,number,number]) {
  const j = STAR_STRIDE * i;
  data[j] = p.x - origin.x; data[j+1] = p.y - origin.y; data[j+2] = p.z - origin.z;
  data[j+3] = v?.x ?? 0; data[j+4] = v?.y ?? 0; data[j+5] = v?.z ?? 0;
  data[j+6] = magnitude;
  data[j+7] = rgb[0]; data[j+8] = rgb[1]; data[j+9] = rgb[2];
  data[j+10] = typeof id === 'number' ? id : starScintillationPhase(id, i);
}

export function packStarVertices(sources: readonly PreparedGalaxyPointSource[], origin: Vector3) {
  const data = new Float32Array(sources.length * STAR_STRIDE);
  for (let i = 0; i < sources.length; i++) {
    const star = sources[i];
    writeStarVertex(data, i, star.id, star.emitterPositionParsec, origin, star.velocityKilometresPerSecond,
      star.absoluteVisualMagnitude + star.extinctionMagnitude, star.linearRgb);
  }
  return data;
}

// Canvas needs the full field. A pointer hit only materialises stars within
// the query cone. Matched Gaia rows retain their real identities in both.
export function unpackStellarField(data: Float32Array, origin: Vector3, time: number,
  gaiaRows?: Uint32Array, accepts?: (offset:number) => boolean) {
  const sources: PreparedGalaxyPointSource[] = [];
  for (let j=0; j<data.length; j+=STAR_STRIDE) {
    if (accepts && !accepts(j)) continue;
    const x=data[j], y=data[j+1], z=data[j+2];
    const d=Math.hypot(x,y,z);
    const row=gaiaRows?.[j/STAR_STRIDE];
    sources.push({
      id:row?'gaia-dr3-bright-'+row:'tracer-'+(j/STAR_STRIDE),
      role:row?'observed-bright-star':'model-population-tracer', distanceParsec:d,
      emitterPositionParsec:{x:x+origin.x, y:y+origin.y, z:z+origin.z},
      skyDirection:{x:x/d,y:y/d,z:z/d},
      velocityKilometresPerSecond:{x:data[j+3],y:data[j+4],z:data[j+5]},
      absoluteVisualMagnitude:data[j+6], extinctionMagnitude:0,
      apparentVisualMagnitude:data[j+6]+5*Math.log10(d/10), preparationTimeYears:time,
      linearRgb:[data[j+7],data[j+8],data[j+9]],
    });
  }
  return sources;
}
