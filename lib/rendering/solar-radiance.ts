import type { ObservationMode } from './contracts.ts';
import { galaxyPixelWriter, type GalaxyColourGrade, type GalaxyRadianceResult } from './galaxy-radiance.ts';

export const SOLAR_BANDS_PATH = '/data/solar-radiance-v2.bin.gz';
export const SOLAR_WIDTH = 2048;
export const SOLAR_HEIGHT = SOLAR_WIDTH / 2;
const size = SOLAR_WIDTH * SOLAR_HEIGHT;
// Delta code each scanline of ungraded log radiance. Keep colour differences
// separate to improve compression. The logarithmic step is below 0.03%.
const scale = 3600;
const encode = (v: number) => Math.round(scale * Math.log1p(v));

export function writeSolarRow(target: Uint16Array, row: number, ray: (x: number) => GalaxyRadianceResult) {
  let lastR=0, lastG=0, lastB=0;
  for (let x=0; x<SOLAR_WIDTH; x++) {
    const sample=ray(x);
    const g=encode(sample.green), r=encode(sample.red)-g, b=encode(sample.blue)-g;
    const i=row*SOLAR_WIDTH+x;
    target[i]=g-lastG; target[i+size]=r-lastR; target[i+2*size]=b-lastB;
    lastR=r; lastG=g; lastB=b;
  }
}

// In-place decoding keeps the worker's resident data at six bytes per direction.
export function decodeSolarBands(buffer: ArrayBuffer) {
  const values=new Uint16Array(buffer);
  if (values.length !== 3 * size) throw new Error('Incomplete solar radiance data');
  for (let row=0; row<SOLAR_HEIGHT; row++) {
    let r=0, g=0, b=0;
    for (let i=row*SOLAR_WIDTH; i<(row+1)*SOLAR_WIDTH; i++) {
      g+=values[i]; r+=values[i+size]; b+=values[i+size*2];
      values[i]=g+r; values[i+size]=g; values[i+size*2]=g+b;
    }
  }
  return values;
}

const decoded = Float64Array.from({ length: 65536 }, (_,i)=>Math.expm1(i/scale));
export function solarRadianceAt(bands: Uint16Array, index: number) {
  return {red:decoded[bands[index]],green:decoded[bands[index+size]],blue:decoded[bands[index+2*size]]};
}

export function renderSolarPixels(bands: Uint16Array, mode: Exclude<ObservationMode, 'near-infrared'>, grade: GalaxyColourGrade) {
  const pixels = new Uint8ClampedArray(size * 4);
  const write = galaxyPixelWriter(pixels, mode, grade);
  for (let i=0; i<size; i++) write(i*4,solarRadianceAt(bands,i));
  return pixels;
}
