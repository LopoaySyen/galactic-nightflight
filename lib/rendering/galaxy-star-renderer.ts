import { dustSurveys } from './dust-surveys.ts';
import { lensedPointImages, usesOrbitTable, type LensView } from '../physics/gravitational-lensing.ts';
import {solarSurveyWeight} from './solar-star.ts';
import { apparentMagnitude } from "../physics/photometry.ts";
import { pointSourcePositionAtTime } from "../physics/kinematics.ts";
import type { Vector3 } from "../physics/vector.ts";
import type { ObservationMode, PointSourceSample, ProjectedPointSource, ViewCamera } from "./contracts.ts";
import { extinctionRatio, integrateVisualExtinctionMagnitude } from "./galaxy-radiance.ts";
import { createCameraBasis } from "./projection.ts";
import { benchmarkLinearRgbFromTemperature } from "./spectrum.ts";

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));
let referenceAtlas: Uint8Array | undefined;
let referenceExtinctionCache = new WeakMap<PointSourceSample, number>();

/** Re-anchor measured brightness when the dust model changes; a binary
 * catalogue's stored reference belonged to the model used at export time. */
function currentReferenceExtinction(emitter: PointSourceSample): number {
  if (referenceAtlas !== dustSurveys()) {
    referenceAtlas = dustSurveys();
    referenceExtinctionCache = new WeakMap();
  }
  const cached = referenceExtinctionCache.get(emitter);
  if (cached !== undefined) return cached;
  const distance = Math.hypot(emitter.positionParsec.x + 8277, emitter.positionParsec.y, emitter.positionParsec.z);
  const value = integrateVisualExtinctionMagnitude({ x: -8277, y: 0, z: 0 }, emitter.positionParsec,
    distance < 800 ? 8 : distance < 4000 ? 12 : 18);
  referenceExtinctionCache.set(emitter, value);
  return value;
}

export interface PreparedGalaxyPointSource {
  id: string;
  distanceParsec: number;
  apparentVisualMagnitude: number;
  linearRgb: readonly [number, number, number];
  extinctionMagnitude: number;
  displayName?: string;
  role: PointSourceSample["role"];
  skyDirection: Vector3;
  emitterPositionParsec: Vector3;
  velocityKilometresPerSecond?: Vector3;
  absoluteVisualMagnitude: number;
  preparationTimeYears: number;
}

type PointVisitor = (emitter: PointSourceSample, position: Vector3, distance: number,
  absolute: number, extinction: number, apparent: number, colour: readonly [number,number,number]) => void;

/** Share motion, extinction and photometry between the pickable catalogue
 * and direct GPU packing. No camera-dependent culling belongs here. */
export function visitGalaxyPoints(
  emitters: readonly PointSourceSample[],
  observer: Vector3,
  time: number,
  preliminaryLimit: number,
  finalLimit: number,
  visit: PointVisitor,
  mode: ObservationMode = "camera",
  lens?: LensView,
) {
  const ratio = extinctionRatio(mode);
  // The shader ignores sources beyond 20 Einstein radii. Reserve extra
  // faint stars only inside its conservative infinite-distance cone.
  const aligned = lens && !usesOrbitTable(lens) ? 1/Math.sqrt(1+400*lens.strength) : -1;
  const atOrigin = time===0 && observer.x===-8277 && observer.y===0 && observer.z===0;
  const localWeight = solarSurveyWeight(observer,time);
  const localDimming = localWeight > 0 ? -2.5 * Math.log10(localWeight) : Infinity;
  for (const emitter of emitters) {
    if (emitter.solarNeighbourhoodOnly && localWeight <= 0) continue;
    const position = pointSourcePositionAtTime(emitter, time);
    const distance = Math.hypot(position.x-observer.x, position.y-observer.y, position.z-observer.z);
    if (!(distance > 1e-8)) continue;
    const absolute = emitter.absoluteVisualMagnitude + (emitter.solarNeighbourhoodOnly ? localDimming : 0);
    const uncorrected = apparentMagnitude(absolute, distance, 0);
    const measured = emitter.role === "observed-bright-star";
    const atReference = measured && atOrigin;
    // Catalogue light has already crossed the reference column. A less
    // dusty path can brighten a real star enough to cross the cut.
    const reference = measured && (!atReference || ratio !== 1) ? currentReferenceExtinction(emitter) : 0;
    const boost = lens && distance>lens.distance && (aligned<0 ||
      (position.x-observer.x)*lens.direction.x + (position.y-observer.y)*lens.direction.y +
      (position.z-observer.z)*lens.direction.z >= aligned*distance);
    if (uncorrected - reference > preliminaryLimit+(boost?3.1:0)) continue;
    const budget = boost ? Infinity : finalLimit - uncorrected + reference;
    if (budget < 0) continue;
    // The measured reference is always optical. Apply the selected
    // transmission only to the new ray, including at the solar origin.
    const column = atReference ? reference : integrateVisualExtinctionMagnitude(observer, position,
      distance < 800 ? 8 : distance < 4_000 ? 12 : 18, (budget + 0.01) / ratio);
    const extinction = ratio * column - reference;
    const apparent = uncorrected + extinction;
    if (!boost && apparent > finalLimit) continue;
    const rgb = benchmarkLinearRgbFromTemperature(emitter.effectiveTemperatureKelvin);
    const reddening = clamp(extinction / 6, -0.45, 1);
    const red = rgb[0] * (1 + 0.32 * reddening);
    const green = rgb[1] * (1 - 0.08 * reddening);
    const blue = rgb[2] * (1 - 0.58 * reddening);
    const maximum = Math.max(red, green, blue, 1e-8);
    visit(emitter, position, distance, absolute, extinction, apparent, [red/maximum,green/maximum,blue/maximum]);
  }
}

export function prepareGalaxyPointSources(
  emitters: readonly PointSourceSample[],
  observer: Vector3,
  preliminaryMagnitudeLimit = 13.8,
  simulationTimeYears = 0,
  mode: ObservationMode = "camera",
): PreparedGalaxyPointSource[] {
  const preparedSources: PreparedGalaxyPointSource[] = [];
  visitGalaxyPoints(emitters, observer, simulationTimeYears, preliminaryMagnitudeLimit, Infinity,
    (emitter, position, distance, absolute, extinction, apparent, linearRgb) => {
      const inverse = 1/distance;
      preparedSources.push({
        id: emitter.id,
        emitterPositionParsec: position,
        velocityKilometresPerSecond: emitter.velocityKilometresPerSecond,
        absoluteVisualMagnitude: absolute,
        preparationTimeYears: simulationTimeYears,
        distanceParsec: distance,
        apparentVisualMagnitude: apparent,
        linearRgb,
        extinctionMagnitude: extinction,
        displayName: emitter.displayName,
        role: emitter.role,
        skyDirection: {
          x:(position.x-observer.x)*inverse,
          y:(position.y-observer.y)*inverse,
          z:(position.z-observer.z)*inverse,
        },
      });
    }, mode);
  return preparedSources;
}

export function projectPreparedGalaxyPointSources(
  preparedSources: readonly PreparedGalaxyPointSource[],
  camera: ViewCamera,
  canvasWidth: number,
  canvasHeight: number,
  liveObserverPositionParsec?: Vector3,
  liveTimeYears?: number,
  lens: LensView | null = null,
): ProjectedPointSource[] {
  const projectedSources: ProjectedPointSource[] = [];
  const basis = createCameraBasis(camera);
  const tangentX = Math.tan(camera.horizontalFieldOfViewDegrees * Math.PI / 360);
  const tangentY = tangentX * canvasHeight / canvasWidth;
  for (const source of preparedSources) {
    if (!Number.isFinite(source.absoluteVisualMagnitude) || !Number.isFinite(source.extinctionMagnitude)
      || !source.linearRgb.every(Number.isFinite)) continue;
    const dt = ((liveTimeYears ?? source.preparationTimeYears)-source.preparationTimeYears)*1.022712165e-6;
    const velocity = source.velocityKilometresPerSecond;
    const x = liveObserverPositionParsec ? source.emitterPositionParsec.x+(velocity?.x??0)*dt-liveObserverPositionParsec.x : source.skyDirection.x;
    const y = liveObserverPositionParsec ? source.emitterPositionParsec.y+(velocity?.y??0)*dt-liveObserverPositionParsec.y : source.skyDirection.y;
    const z = liveObserverPositionParsec ? source.emitterPositionParsec.z+(velocity?.z??0)*dt-liveObserverPositionParsec.z : source.skyDirection.z;
    const length = Math.hypot(x,y,z);
    if(length<1e-8) continue;
    const distanceParsec=liveObserverPositionParsec ? length : source.distanceParsec;
    for(const image of lensedPointImages({x:x/length,y:y/length,z:z/length},distanceParsec,lens)) {
    const direction=image.direction;
    const front=direction.x*basis.forward.x+direction.y*basis.forward.y+direction.z*basis.forward.z;
    if(!Number.isFinite(front)||front<=0)continue;
    const screenX=(direction.x*basis.right.x+direction.y*basis.right.y+direction.z*basis.right.z)/(front*tangentX);
    const screenY=(direction.x*basis.up.x+direction.y*basis.up.y+direction.z*basis.up.z)/(front*tangentY);
    if(Math.abs(screenX)>1||Math.abs(screenY)>1)continue;
    projectedSources.push({
      id:source.id, role:source.role, displayName:source.displayName,
      canvasX:(screenX+1)*canvasWidth/2,canvasY:(1-screenY)*canvasHeight/2,
      distanceParsec,
      // Observed sources store a signed correction relative to solar-reference
      // extinction, not an absolute dust column. Keep the physical API non-negative.
      apparentVisualMagnitude:(liveObserverPositionParsec ? apparentMagnitude(source.absoluteVisualMagnitude,distanceParsec,0)+source.extinctionMagnitude : source.apparentVisualMagnitude)-2.5*Math.log10(Math.max(image.magnification,1e-7)),
      extinctionMagnitude:source.extinctionMagnitude,linearRgb:source.linearRgb,
      skyDirection:direction,
    });
  }
  }
  return projectedSources;
}

export function projectGalaxyPointSources(
  emitters: readonly PointSourceSample[],
  observerPositionParsec: Vector3,
  camera: ViewCamera,
  canvasWidth: number,
  canvasHeight: number,
  preliminaryMagnitudeLimit = 13.8,
  simulationTimeYears = 0,
): ProjectedPointSource[] {
  return projectPreparedGalaxyPointSources(
    prepareGalaxyPointSources(
      emitters,
      observerPositionParsec,
      preliminaryMagnitudeLimit,
      simulationTimeYears,
    ),
    camera,
    canvasWidth,
    canvasHeight,
  );
}
