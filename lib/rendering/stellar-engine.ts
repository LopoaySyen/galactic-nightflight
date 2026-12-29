import { lensView } from '../physics/gravitational-lensing.ts';
import { dustSurveys } from './dust-surveys.ts';
import type { ObservationMode, PointSourceSample } from './contracts.ts';
import type { Vector3 } from '../physics/vector.ts';
import { allExtragalacticSources, cataloguedExtragalacticSources, prepareExtragalacticSources, type PreparedExtragalacticSource } from './extragalactic-catalog.ts';
import { prepareGalaxyPointSources, visitGalaxyPoints } from './galaxy-star-renderer.ts';
import { solarSurveyWeight } from './solar-star.ts';
import { SOLAR_TRACERS_PATH, atSolarOrigin, writeStarVertex, STAR_STRIDE } from './stellar-buffer.ts';
import { openGaiaBrightStarCatalog } from './gaia-bright-star-catalog.ts';
import { loadSkyBinary } from './sky-assets.ts';
import { ResolvedForeground } from './resolved-foreground.ts';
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
  private preparedDust?: Uint8Array;
  private preparedModel = false;
  private preparedGaia?: PointSourceSample[];
  private solar?: Promise<Float32Array<ArrayBuffer> | null>;
  private catalogueChanged = false;
  private foreground = new ResolvedForeground();

  setCatalogue(anchors: PointSourceSample[], includeModel: boolean) {
    this.anchors = anchors;
    this.includeModel = includeModel;
    this.catalogueChanged = true;
  }

  // Descriptive records stay in the compact table until a star is picked.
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

  private async solarTracers() {
    this.solar ??= loadSkyBinary(SOLAR_TRACERS_PATH).then(data => {
      if (!data.byteLength || data.byteLength % (STAR_STRIDE * 4)) throw new Error('Incomplete stellar field');
      return new Float32Array(data);
    }).catch(() => null);
    return this.solar;
  }

  private async stellarField(position: Vector3, time: number, mode: ObservationMode,
    preview?: (data:Float32Array<ArrayBuffer>)=>void, lensBackground=false) {
    const measured = !this.includeModel;
    const weight = measured ? 1 : solarSurveyWeight(position,time);
    const gaia = weight > 0 ? this.gaia : undefined;
    const solar = !measured && time === 0 && atSolarOrigin(position);
    this.rows = undefined;
    if (measured && !gaia) return new Float32Array(0);
    // The compact solar cache was culled and attenuated in visible light.
    const seed = solar && mode !== 'near-infrared' ? await this.solarTracers() : null;
    if (seed && !gaia) return seed;
    // The faintest displayed band has a 12.4 mag threshold. Leave headroom
    // for the live parallax between two preparations. Keep the full field
    // near a compact lens where additional magnification is possible.
    const { compactObjects, compactObjectAtTime } = await import('./compact-object-catalog.ts');
    // The resolved Kerr renderer samples the source sky *before*
    // magnification, cutting at 12.4 mag. The unresolved point-lens
    // shader needs extra headroom because it applies its cut afterwards.
    const lens = lensBackground ? undefined : compactObjects
      .map(object=>lensView(compactObjectAtTime(object,time),position))
      .find(view=>view && view.distance<1) ?? undefined;
    const limit = 13.4;
    // Gaia, resolved foreground and Galaxy-wide tracers occupy consecutive
    // sections. Only the first section has identifiers in the Gaia table.
    const capacity = (gaia?.length ?? 0) * STAR_STRIDE + (seed?.length ?? 0);
    if (!this.scratch || this.scratch.length < capacity) this.scratch = new Float32Array(capacity);
    let vertices = this.scratch;
    let count = 0;
    if (gaia) {
      const rows = new Uint32Array(gaia.length);
      const dim = -2.5 * Math.log10(weight);
      visitGalaxyPoints(gaia,position,time,limit-dim,limit-dim,
        (emitter,p,_distance,absolute,extinction,_apparent,rgb) => {
          rows[count] = Number(emitter.id.slice('gaia-dr3-bright-'.length));
          writeStarVertex(vertices,count++,emitter.id,p,position,emitter.velocityKilometresPerSecond,absolute+extinction+dim,rgb);
        }, mode, lens);
      this.rows = rows.subarray(0,count);
    }
    if (measured) return vertices.subarray(0,count*STAR_STRIDE);
    if (seed) {
      vertices.set(seed,count*STAR_STRIDE);
      return vertices.subarray(0,count*STAR_STRIDE+seed.length);
    }
    if (!solar) {
      const field = this.foreground.append(vertices,count,position,time,mode);
      vertices = field.buffer;
      count = field.count;
      // Let the player see nearby stars before the distant dust rays finish.
      if (preview && !lens && count) preview(vertices.slice(0,count*STAR_STRIDE));
    }
    const {modelPopulationEmitters} = await import('./model-star-catalog.ts');
    const needed = (count + modelPopulationEmitters.length) * STAR_STRIDE;
    if (vertices.length < needed) {
      const grown = new Float32Array(Math.ceil(needed/(8192*STAR_STRIDE))*8192*STAR_STRIDE);
      grown.set(vertices.subarray(0,count*STAR_STRIDE));
      vertices = grown;
    }
    this.scratch=vertices;
    visitGalaxyPoints(modelPopulationEmitters,position,time,limit,limit,
      (emitter,p,_distance,absolute,extinction,_apparent,rgb) => {
        writeStarVertex(vertices,count++,emitter.id,p,position,emitter.velocityKilometresPerSecond,absolute+extinction,rgb);
      }, mode, lens);
    return vertices.subarray(0,count*STAR_STRIDE);
  }

  async prepare(request: SkyComputeRequest, preview?:(field:SkyPointResult)=>void): Promise<SkyPointResult | undefined> {
    const { position, timeYears, mode } = request;
    const includeModel = this.includeModel;
    const infrared = mode === "near-infrared";
    const gaia = this.gaia;
    const dust = dustSurveys();
    if (dust !== this.preparedDust) {
      this.foreground = new ResolvedForeground();
      this.prepared = undefined;
      this.preparedDust = dust;
    }
    if (request.scrubbing && includeModel) {
      // Dragging the map can cross kiloparsecs per event. Sample the actual
      // local population at each accepted position, without waiting for the
      // distant rays. Reusing scratch invalidates the previous complete field.
      this.prepared=undefined;
      const {buffer,count}=this.foreground.append(this.scratch ?? new Float32Array(0),0,position,timeYears,mode,request.scrubbing==='flight');
      this.scratch=buffer;
      const sources=prepareGalaxyPointSources(this.anchors,position,11,timeYears,mode);
      return {id:request.id,position,timeYears,sources,includeModel,infrared,partial:true,
        vertices:buffer.slice(0,count*STAR_STRIDE),galaxies:[]};
    }
    const sameBand = (this.prepared?.mode === "near-infrared") === infrared;
    const previous = sameBand && this.prepared?.lensBackground === request.lensBackground && this.preparedModel===includeModel && this.preparedGaia===gaia ? this.prepared : undefined;
    const travel = distance(previous?.position,position);
    const dt = Math.abs((previous?.timeYears ?? 0)-timeYears);
    const settled = (request.width >= 384 || request.lensBackground) && (travel>1e-9 || dt>1e-9);
    if (!request.replay && !this.catalogueChanged && previous?.mode === mode && previous.catalogueVersion === request.catalogueVersion &&
        travel < 1 && dt < 1000 && !settled) return;
    const anchors = this.anchors;
    this.catalogueChanged = false;
    if (travel > 0) this.galaxies = prepareExtragalacticSources(
      includeModel ? allExtragalacticSources : cataloguedExtragalacticSources, position, mode);
    const sources = prepareGalaxyPointSources(anchors,position,mode === 'camera' || mode === 'near-infrared' ? 16.5 : 11,timeYears,mode);
    const result = (vertices:Float32Array<ArrayBuffer>):SkyPointResult => ({
      id:request.id, position, timeYears, sources, galaxies:this.galaxies, vertices,
      gaiaRows:this.rows?.slice(), includeModel, infrared,
    });
    if (travel > 0 || dt > 0) {
      const onLocal = preview && travel > 100 && !request.moving
        ? (local:Float32Array<ArrayBuffer>)=>preview({...result(local),partial:true}) : undefined;
      this.field = await this.stellarField(position,timeYears,mode,onLocal,request.lensBackground);
    }
    this.prepared = request;
    this.preparedModel = includeModel;
    this.preparedGaia = gaia;
    return result(this.field.slice());
  }
}
