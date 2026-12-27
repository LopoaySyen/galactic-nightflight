import type { PointSourceSample } from './contracts.ts';
import type { Vector3 } from '../physics/vector.ts';
import { allExtragalacticSources, cataloguedExtragalacticSources, prepareExtragalacticSources, type PreparedExtragalacticSource } from './extragalactic-catalog.ts';
import { prepareGalaxyPointSources, visitGalaxyPoints } from './galaxy-star-renderer.ts';
import { atSolarOrigin, writeStarVertex, STAR_STRIDE } from './stellar-buffer.ts';
import { openGaiaBrightStarCatalog } from './gaia-bright-star-catalog.ts';
import { loadSkyBinary } from './sky-assets.ts';
import type { SkyComputeRequest, SkyPointResult } from './sky-compute.worker.ts';

const distance = (a: Vector3 | undefined, b: Vector3) => a ? Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z) : Infinity;

// Transfer bulk populations as vertex attributes, with Gaia row numbers for
// picking. Only the small set of anchors needs structured JS data for labels.
export class StellarEngine {
  private prepared?: SkyComputeRequest;
  private field = new Float32Array(0);
  private gaia?: PointSourceSample[];
  private rows?: Uint32Array<ArrayBuffer>;
  private scratch?: Float32Array<ArrayBuffer>;
  private galaxies: PreparedExtragalacticSource[] = [];
  private anchors: PointSourceSample[] = [];
  private includeModel = false;
  private preparedModel = false;
  private solar?: Promise<Float32Array<ArrayBuffer> | null>;
  private catalogueChanged = false;

  setCatalogue(anchors: PointSourceSample[], includeModel: boolean) {
    this.anchors = anchors;
    this.includeModel = includeModel;
    this.catalogueChanged = true;
  }

  // Only materialise the full six-dimensional sample on request. Leave
  // descriptive records in the binary table until the observer picks a star.
  setGaia(buffer: ArrayBuffer, excluded: readonly number[]) {
    const table = openGaiaBrightStarCatalog(buffer);
    const merged = new Set(excluded);
    this.gaia = [];
    for (let i=1; i<=table.sourceCount; i++) {
      if (merged.has(i)) continue;
      const point = table.row(i, false);
      if (point) this.gaia.push(point);
    }
    this.prepared = undefined;
  }

  private async stellarField(position: Vector3, time: number) {
    const measured = !this.includeModel;
    this.rows = undefined;
    if (measured && !this.gaia) return new Float32Array(0);
    if (!measured && time === 0 && atSolarOrigin(position)) {
      this.solar ??= loadSkyBinary('/data/solar-tracers-v1.bin.gz').then(data => {
        if (!data.byteLength || data.byteLength % (STAR_STRIDE * 4)) throw new Error('Incomplete stellar field');
        return new Float32Array(data);
      }).catch(() => null);
      const seed = await this.solar;
      if (seed) return seed;
    }
    const population = measured ? this.gaia! : (await import('./model-star-catalog.ts')).modelPopulationEmitters;
    // The faintest displayed band has a 12.4 mag threshold. Leave headroom
    // for the live parallax between two preparations. Keep the full field
    // near a compact lens where additional magnification is possible.
    const { compactObjects, compactObjectAtTime } = await import('./compact-object-catalog.ts');
    const lens = compactObjects.some(object=>distance(compactObjectAtTime(object,time).positionParsec,position)<1);
    const limit = lens ? 16.5 : 13.4;
    const length = population.length * STAR_STRIDE;
    if (!this.scratch || this.scratch.length < length) this.scratch = new Float32Array(length);
    const vertices = this.scratch;
    const rows = measured ? new Uint32Array(population.length) : undefined;
    let count = 0;
    visitGalaxyPoints(population, position, time, limit, lens ? Infinity : limit,
      (emitter, p, _distance, absolute, extinction, _apparent, rgb) => {
        if (rows) rows[count] = Number(emitter.id.slice('gaia-dr3-bright-'.length));
        writeStarVertex(vertices, count++, emitter.id, p, position, emitter.velocityKilometresPerSecond, absolute+extinction, rgb);
      });
    this.rows = rows?.subarray(0,count);
    return vertices.subarray(0, count * STAR_STRIDE);
  }

  async prepare(request: SkyComputeRequest): Promise<SkyPointResult | undefined> {
    const { position, timeYears, mode } = request;
    const includeModel = this.includeModel;
    const previous = this.preparedModel===includeModel ? this.prepared : undefined;
    const travel = distance(previous?.position,position);
    const dt = Math.abs((previous?.timeYears ?? 0)-timeYears);
    const settled = request.width >= 384 && (travel>1e-9 || dt>1e-9);
    if (!this.catalogueChanged && previous?.mode === mode && previous.catalogueVersion === request.catalogueVersion &&
        travel < 1 && dt < 1000 && !settled) return;
    const anchors = this.anchors;
    this.catalogueChanged = false;
    if (travel > 0 || dt > 0) this.field = await this.stellarField(position,timeYears);
    if (travel > 0) this.galaxies = prepareExtragalacticSources(
      includeModel ? allExtragalacticSources : cataloguedExtragalacticSources, position);
    const sources = prepareGalaxyPointSources(anchors,position,mode === 'camera' || mode === 'near-infrared' ? 16.5 : 11,timeYears);
    this.prepared = request;
    this.preparedModel = includeModel;
    return {id:request.id, position, timeYears, sources, galaxies:this.galaxies, vertices:this.field.slice(), gaiaRows:this.rows?.slice()};
  }
}
