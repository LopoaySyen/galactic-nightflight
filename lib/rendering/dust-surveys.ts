import grids from './dust-grids.json' with { type: 'json' };
import type { Vector3 } from '../physics/vector.ts';
import { loadSkyBinary } from './sky-assets.ts';

export const DUST_GRIDS = grids;
// The analytic disc and the GPU atlas use relative densities. Survey values
// are the square root of differential visual extinction in magnitudes per pc.
export const VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE = 0.00072;
const toDensity = grids.maxMagnitudePerParsec /
  (255 * 255 * VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE);

let atlas: Uint8Array | undefined;
let loading: Promise<Uint8Array> | undefined;

export function dustSurveys() { return atlas; }

// Install the same immutable volume on the main thread and in both workers.
// If the download is unavailable all three continue with the analytic model.
export function installDustSurveys(bytes: Uint8Array) {
  if (bytes.length !== grids.width * grids.height * 2) throw new Error('Unexpected dust volume size');
  atlas = bytes;
  return bytes;
}

export function loadDustSurveys() {
  loading ??= loadSkyBinary(grids.path).then(buffer => installDustSurveys(new Uint8Array(buffer)));
  return loading;
}

type Grid = typeof grids.local;
const stride = grids.width * 2;
function sampleSlice(data: Uint8Array, offset: number, dx: number, dy: number) {
  const lower = data[offset] + dx * (data[offset+2] - data[offset]);
  offset += stride;
  return lower + dy * (data[offset] + dx * (data[offset+2] - data[offset]) - lower);
}

// Interpolate encoded texels before decoding, exactly as in the WebGL path.
type Model = number | ((position: Vector3) => number);
const fallback = (p: Vector3, model: Model) => typeof model === 'number' ? model : model(p);

function sample(data: Uint8Array, g: Grid, p: Vector3, background: Model | 'coverage') {
  const x = (p.x - g.origin[0]) / g.step[0];
  const y = (p.y - g.origin[1]) / g.step[1];
  const z = (p.z - g.origin[2]) / g.step[2];
  const [nx, ny, nz] = g.shape;
  if (x < 0 || y < 0 || z < 0 || x >= nx-1 || y >= ny-1 || z >= nz-1)
    return background === 'coverage' ? 0 : fallback(p, background);
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const dx = x - ix, dy = y - iy, dz = z - iz;
  const columns = Math.floor(grids.width / nx);
  const start = (g.row + iy) * stride + ix * 2;
  const a = start + Math.floor(iz / columns) * ny * stride + (iz % columns) * nx * 2;
  const b = start + Math.floor((iz + 1) / columns) * ny * stride + ((iz + 1) % columns) * nx * 2;
  const weight = sampleSlice(data, a+1, dx, dy) * (1-dz) + sampleSlice(data, b+1, dx, dy) * dz;
  if (background === 'coverage') return weight / 255;
  if (!weight) return fallback(p, background);
  const encoded = sampleSlice(data, a, dx, dy) * (1-dz) + sampleSlice(data, b, dx, dy) * dz;
  const measured = encoded * encoded * toDensity;
  // In a covered voxel the model drops out. Most star rays in the plane
  // pass through thousands of such samples, so skip the analytic field.
  if (weight >= 255 - 1e-10) return measured;
  const base = fallback(p, background);
  return base + weight / 255 * (measured - base);
}

/** Mean spatial blend along the indicated path. A weight says which map
 * was used, not how certain it is or how much light that map absorbed. */
export function dustCoverage(origin: Vector3, direction: Vector3, distance: number) {
  if (!atlas) return { local: 0, inner: 0, model: 1, clouds: false };
  const count = Math.max(1, Math.ceil(distance / 16));
  let local = 0, inner = 0, clouds = false;
  for (let i = 0; i < count; i++) {
    const d = distance * (i + .5) / count;
    const p = {x:origin.x+d*direction.x, y:origin.y+d*direction.y, z:origin.z+d*direction.z};
    const nearby = sample(atlas, grids.local, p, 'coverage');
    local += nearby;
    const disc = sample(atlas, grids.inner, p, 'coverage');
    inner += (1 - nearby) * disc;
    if (disc < 1 && !clouds && inCloudVolume(p)) clouds = sample(atlas, grids.clouds, p, 0) * (1 - disc) > .1;
  }
  return { clouds, local: local / count, inner: inner / count, model: Math.max(0, 1 - (local + inner) / count) };
}

function inCloudVolume(p: Vector3, margin = 0) {
  return Math.abs(p.x) < 192 + margin && Math.abs(p.y - 80) < 176 + margin && Math.abs(p.z) < 48 + margin;
}

/** Both surveys estimate the same column. Never add them on top of each
 * other or the analytic model. Local data take precedence in the overlap. */
function densityAt(data: Uint8Array, p: Vector3, background: Model) {
  // The cloud layer represents extra opacity inside the analytic model.
  // A surveyed cell still replaces that entire model, including the clouds.
  let value = inCloudVolume(p) ? fallback(p, background) + sample(data, grids.clouds, p, 0) : background;
  if (p.x > -8277 && p.x < 8000 && Math.abs(p.y) < 8192)
    value = sample(data, grids.inner, p, value);
  if (Math.abs(p.x+8277) < 1248 && Math.abs(p.y) < 1248)
    return sample(data, grids.local, p, value);
  return fallback(p, value);
}

export type DustSegment = { direction: Vector3; length: number; resolveForeground?: boolean };

// Emission is smooth on a longer scale than extinction. Integrate the
// measured component within each radiance step without sampling the full
// stellar field repeatedly. The same quadrature is used by WebGL.
export function surveyedDensity(p: Vector3, background: Model, segment?: DustSegment) {
  if (!atlas) return fallback(p, background);
  const length = segment?.length ?? 0;
  const half = length * .5;
  if (Math.abs(p.z) > 640 + half || Math.abs(p.y) > 8192 + half ||
      p.x < -9557 - half || p.x > 4500 + half) return fallback(p, background);
  if (!segment || length <= 4) return densityAt(atlas, p, background);
  const d = segment.direction;
  if (Math.abs(p.z) > 640 + half * Math.abs(d.z)) return fallback(p, background);
  const local = Math.abs(p.x + 8277) < 1248 + half && Math.abs(p.y) < 1248 + half;
  const step = inCloudVolume(p, half) ? 4 : local ? 12 : 56 / (1 + 2 * Math.abs(d.z));
  const count = Math.min(32, Math.ceil(length / step));
  if (count === 1) return densityAt(atlas, p, background);
  const base = fallback(p, background);
  const q = { x: 0, y: 0, z: 0 };
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const offset = (i + .5) * length / count - half;
    q.x = p.x + d.x * offset;
    q.y = p.y + d.y * offset;
    q.z = p.z + d.z * offset;
    sum += densityAt(atlas, q, base);
  }
  return sum / count;
}
