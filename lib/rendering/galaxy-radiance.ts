import { nucleus, clusterLight, discLight, clusterShell, resolvedClusterShare } from "./nuclear-bulge.ts";
import { type DustSegment, surveyedDensity, dustSurveys, VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE } from './dust-surveys.ts';
import { fluxRatioFromMagnitudeDifference } from '../physics/photometry.ts';
import { diffuseFraction } from './stellar-luminosity.ts';
import { lensedBackgroundDirection, type LensView } from '../physics/gravitational-lensing.ts';
import type { Vector3 } from "../physics/vector.ts";
import type { ObservationMode, ViewCamera } from "./contracts.ts";
import { createCameraBasis } from "./projection.ts";

const SOLAR_RADIUS_PARSEC = 8_277;
export const BAR_ANGLE_RADIANS = (27 * Math.PI) / 180;
export { VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE };
// Relative to the diffuse layer's reference coefficient. This is a smooth
// approximation, not a map of individual clouds. See resolved-foreground.md.
export const CENTRAL_DUST = { radialSigma: 100, verticalSigma: 18, peak: 73 } as const;
// The central channel of the simulated near-IR composite. A dust-only
// comparison using visual luminosities, not calibrated J/H/K photometry.
export const INFRARED_EXTINCTION_RATIO = 0.26;
export const extinctionRatio = (mode: ObservationMode) => mode === 'near-infrared' ? INFRARED_EXTINCTION_RATIO : 1;
export const RAY_LENGTH_PARSEC = 32_000;
export const RADIANCE_SEGMENTS = 96;
export const NUCLEAR_RADIANCE_SEGMENTS = 48;
const rayDistanceEnds=Float64Array.from({length:RADIANCE_SEGMENTS},(_,i)=>RAY_LENGTH_PARSEC*((i+1)/RADIANCE_SEGMENTS)**1.52);

export type GalaxyColourGrade = "observational" | "immersive";

export interface GalacticFieldSample {
  thinDiscEmissivity: number;
  thickDiscEmissivity: number;
  barBulgeEmissivity: number;
  nuclearEmissivity: number;
  clusterEmissivity?: number;
  dustRelativeDensity: number;
}

export type GalacticFieldSampler = (positionParsec: Vector3, segment?: DustSegment) => GalacticFieldSample;

export interface GalaxyRadianceResult {
  red: number;
  green: number;
  blue: number;
  visualExtinctionMagnitude: number;
}

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export function spiralArmPhase(radiusParsec: number) {
  return 0.28 + Math.log(radiusParsec / SOLAR_RADIUS_PARSEC) / Math.tan(12.5 * Math.PI / 180);
}

export function spiralArmField(radiusParsec: number, azimuthRadians: number): number {
  if (radiusParsec < 2400 || radiusParsec > 17000) return 0;
  const basePhase = spiralArmPhase(radiusParsec);
  let response = 0;
  for (let arm = 0; arm < 4; arm++) {
    const angle = azimuthRadians - basePhase - arm * Math.PI / 2;
    const wrapped = angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
    response += Math.exp(-0.5 * (wrapped / 0.105) ** 2);
  }
  return clamp(response, 0, 1.35);
}

// Keep the azimuthal light budget when concentrating young stars into
// the existing four arms. The angular mean of four Gaussian ridges with
// sigma 0.105 rad is 4σ/√(2π). The contrast is an illustrative optical
// value, not a measurement of the Milky Way from outside.
const meanArmField = 4 * .105 / Math.sqrt(2 * Math.PI);
const meanThinLight = .76 + .42 * meanArmField;
const armExcess = 1.35;
export const MAX_THIN_LIGHT = meanThinLight * (1 + armExcess) / (1 + armExcess * meanArmField);

export function thinDiscLight(radius: number, arms: number) {
  const edge = clamp(Math.min(radius - 2400, 17000 - radius) / 750, 0, 1);
  const excess = armExcess * edge * edge * (3 - 2 * edge);
  return meanThinLight * (1 + excess * arms) / (1 + excess * meanArmField);
}

export function cloudLatticeValue(a: number, b: number, c: number) {
  let value = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295 * 2 - 1;
}

/** Smooth, bounded, fixed 3-D density fluctuations. These are a phenomenological
 * cloud model, not measured cloud identities or a fitted dust posterior. */
function cloudDensityVariation(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(
    mix(mix(cloudLatticeValue(ix,iy,iz),cloudLatticeValue(ix+1,iy,iz),fx), mix(cloudLatticeValue(ix,iy+1,iz),cloudLatticeValue(ix+1,iy+1,iz),fx),fy),
    mix(mix(cloudLatticeValue(ix,iy,iz+1),cloudLatticeValue(ix+1,iy,iz+1),fx), mix(cloudLatticeValue(ix,iy+1,iz+1),cloudLatticeValue(ix+1,iy+1,iz+1),fx),fy),fz);
}

export function sampleGalacticStellarAndDustField(position: Vector3, segment?: DustSegment): GalacticFieldSample {
  const field = sampleGalacticBaseField(position);
  field.dustRelativeDensity = surveyedDensity(position,
    field.dustRelativeDensity + centralDustDensity(position), segment);
  return field;
}

/** Only the analytic disc is baked into the reusable model atlas. */
export function sampleGalacticBaseField(positionParsec: Vector3): GalacticFieldSample {
  const radiusParsec = Math.hypot(positionParsec.x, positionParsec.y);
  const absoluteZParsec = Math.abs(positionParsec.z);
  const azimuthRadians = Math.atan2(positionParsec.y, positionParsec.x);
  const centralHole = 1 - Math.exp(-((radiusParsec / 1_650) ** 2));
  const spiralArms = spiralArmField(radiusParsec, azimuthRadians);

  const thinDiscEmissivity =
    centralHole *
    Math.exp((SOLAR_RADIUS_PARSEC - radiusParsec) / 2_600) *
    Math.exp(-absoluteZParsec / 300) *
    thinDiscLight(radiusParsec, spiralArms);
  const thickDiscEmissivity =
    0.085 *
    Math.exp((SOLAR_RADIUS_PARSEC - radiusParsec) / 3_600) *
    Math.exp(-absoluteZParsec / 900);

  const cosineBar = Math.cos(BAR_ANGLE_RADIANS);
  const sineBar = Math.sin(BAR_ANGLE_RADIANS);
  const xBar = positionParsec.x * cosineBar + positionParsec.y * sineBar;
  const yBar = -positionParsec.x * sineBar + positionParsec.y * cosineBar;
  const boxyRadius =
    ((Math.abs(xBar) / 2_450) ** 4 +
      (Math.abs(yBar) / 760) ** 4 +
      (absoluteZParsec / 520) ** 4) **
    0.25;
  const barTaper = 1 / (1 + Math.exp((Math.abs(xBar) - 5_100) / 260));
  const barBulgeEmissivity = 6.8 * Math.exp(-boxyRadius) * barTaper;

  const clusterEmissivity = clusterLight(positionParsec);
  const nuclearEmissivity = discLight(positionParsec, radiusParsec) + clusterEmissivity;

  const dustRelativeDensity = discDustDensity(positionParsec, radiusParsec, azimuthRadians, centralHole, spiralArms);

  return {
    thinDiscEmissivity,
    thickDiscEmissivity,
    barBulgeEmissivity,
    nuclearEmissivity, clusterEmissivity,
    dustRelativeDensity,
  };
}

// Molecular gas disc shape from McMillan (2017), eq. 4, table 1. Normalise
// at the density maximum. The conversion to optical opacity is an estimate.
// The gas disc is an azimuthal mean. Redistribute some of it into the four
// arms with a wider Gaussian than the stellar ridge. The angular mean of
// the periodic kernel is four times its integral over one arm / 2pi.
const molecularArmMean = 4 * 0.105 / Math.sqrt(Math.PI);
function molecularLayer(radius: number, z: number, arms: number, structure: number) {
  if (z > 1000 || radius === 0) return 0;
  const radial = Math.exp(2 * Math.sqrt(8) - 12000 / radius - radius / 1500);
  const e = Math.exp(-z / 45);
  const taper = clamp(Math.min(radius - 2400, 17000 - radius) / 600, 0, 1);
  const fraction = 0.6 * taper * taper * (3 - 2 * taper);
  const modulation = 1 + fraction * (Math.sqrt(arms) / molecularArmMean - 1);
  return 4.3 * radial * (4 * e / ((1 + e) * (1 + e))) * modulation * (0.45 + 0.55 * structure);
}

// Evaluate below the 125 pc atlas spacing, just like the central star cluster.
export function centralDustDensity(p: Vector3) {
  const { radialSigma, verticalSigma, peak } = CENTRAL_DUST;
  if (Math.abs(p.x) > 6 * radialSigma || Math.abs(p.y) > 6 * radialSigma || Math.abs(p.z) > 6 * verticalSigma) return 0;
  return peak * Math.exp(-0.5 * ((p.x * p.x + p.y * p.y) / (radialSigma * radialSigma) +
    p.z * p.z / (verticalSigma * verticalSigma)));
}

/** Dust-only rays must not evaluate the unrelated stellar emissivity model. */
export function sampleGalacticDustDensity(p: Vector3, segment?: DustSegment) {
  return surveyedDensity(p, modelDust, segment);
}

function modelDust(p: Vector3) {
  return discDustDensity(p) + centralDustDensity(p);
}

function discDustDensity(positionParsec: Vector3,
  radiusParsec = Math.hypot(positionParsec.x, positionParsec.y),
  azimuthRadians = Math.atan2(positionParsec.y, positionParsec.x),
  centralHole = 1 - Math.exp(-((radiusParsec / 1650) ** 2)),
  spiralArms = spiralArmField(radiusParsec, azimuthRadians),
): number {
  const absoluteZParsec = Math.abs(positionParsec.z);
  const dustMidplaneParsec =
    31 * Math.sin(2 * azimuthRadians + radiusParsec / 1_650) +
    17 * Math.sin(5 * azimuthRadians - radiusParsec / 820);
  const dustVerticalDensity = Math.exp(
    -Math.abs(positionParsec.z - dustMidplaneParsec) / 105,
  );
  const dustRadialDensity =
    centralHole * Math.exp((SOLAR_RADIUS_PARSEC - radiusParsec) / 3_500);
  const dustLaneStructure =
    0.56 +
    0.72 * spiralArms +
    0.24 *
      (0.5 +
        0.5 * Math.cos(7 * azimuthRadians - radiusParsec / 610)) **
      5;
  // Small-scale structure stays fixed in Galactic space as the observer moves.
  // Fade out the added detail away from the dusty layer, keeping the original
  // large-scale disc envelope and avoiding invented high-latitude nebulae.
  const cloudStructure = absoluteZParsec < 650
    ? clamp(1 + 1.1 * cloudDensityVariation(positionParsec.x / 220, positionParsec.y / 220, positionParsec.z / 85)
      + 0.55 * cloudDensityVariation(positionParsec.x / 73 + 13, positionParsec.y / 73 - 7, positionParsec.z / 39), 0.12, 2.5)
    : 1;
  return molecularLayer(radiusParsec, absoluteZParsec, spiralArms, cloudStructure) + clamp(
    dustRadialDensity * dustVerticalDensity * dustLaneStructure * cloudStructure,
    0,
    28,
  );

}

export function integrateVisualExtinctionMagnitude(
  observerPositionParsec: Vector3,
  targetPositionParsec: Vector3,
  segments = 18,
  saturationMagnitude = 35,
): number {
  const ray = {
    x: targetPositionParsec.x - observerPositionParsec.x,
    y: targetPositionParsec.y - observerPositionParsec.y,
    z: targetPositionParsec.z - observerPositionParsec.z,
  };
  const distanceParsec = Math.hypot(ray.x, ray.y, ray.z);
  if (!(distanceParsec > 0)) return 0;
  const boundedSegments = Math.max(distanceParsec > 2000 ? 32 : 12, Math.ceil(Math.sqrt(Math.min(distanceParsec,60_000) / 5)), Math.floor(segments));
  const integrationLengthParsec = Math.min(distanceParsec, 60_000);
  let previousDistanceParsec = 0;
  const unitDirection = {
    x: ray.x / distanceParsec,
    y: ray.y / distanceParsec,
    z: ray.z / distanceParsec,
  };
  // Dust contributes only positive attenuation. Once the source is too
  // faint for this pass, the rest of the ray cannot make it visible.
  const saturation = Math.min(35, saturationMagnitude);
  const surveyed = !!dustSurveys();
  let extinctionMagnitude = 0;
  for (let index = 0; index < boundedSegments; index += 1) {
    const distanceEndParsec = integrationLengthParsec * ((index + 1) / boundedSegments) ** 2;
    const stepParsec = distanceEndParsec - previousDistanceParsec;
    const distanceAlongRayParsec = previousDistanceParsec + stepParsec / 2;
    previousDistanceParsec = distanceEndParsec;
    const position = {
      x: observerPositionParsec.x + unitDirection.x * distanceAlongRayParsec,
      y: observerPositionParsec.y + unitDirection.y * distanceAlongRayParsec,
      z: observerPositionParsec.z + unitDirection.z * distanceAlongRayParsec,
    };
    // Resolve the thin nucleus and map voxels at either end of a long
    // sightline. The old fixed grid could skip the whole central layer.
    const z = Math.abs(position.z) - stepParsec * Math.abs(unitDirection.z) / 2;
    const x = Math.abs(position.x) - stepParsec / 2;
    const y = Math.abs(position.y) - stepParsec / 2;
    const nearCore = x < 500 && y < 500 && z < 100;
    const nearSun = surveyed && Math.abs(position.x + SOLAR_RADIUS_PARSEC) < 1250 + stepParsec/2 && y < 1250 && z < 580;
    const inDisc = surveyed && x < 8400 && y < 8200 && z < 640;
    const maxStep = nearCore ? 4 : nearSun ? 16 : inDisc ? 64 / (1 + 2.2 * Math.abs(unitDirection.z)) : stepParsec;
    const count = Math.max(1, Math.ceil(stepParsec / maxStep));
    const ds = stepParsec / count;
    for (let i = 0; i < count; i++) {
      if (count > 1) {
        const s = distanceEndParsec - stepParsec + (i + 0.5) * ds;
        position.x = observerPositionParsec.x + unitDirection.x * s;
        position.y = observerPositionParsec.y + unitDirection.y * s;
        position.z = observerPositionParsec.z + unitDirection.z * s;
      }
      extinctionMagnitude += sampleGalacticDustDensity(position) * VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE * ds;
      if (extinctionMagnitude >= saturation) return saturation;
    }
  }
  return extinctionMagnitude;
}

/** Cumulative transmission to hypothetical point sources along one ray.
 * Reuse each preceding interval to keep the estimate monotone with distance,
 * even through a narrow cloud. These fractions do not include the atmosphere.
 */
export function sightlineTransmission(observer: Vector3, direction: Vector3) {
  let start = observer, lastDistance = 0, magnitude = 0;
  return [200, 1000, 3000].map(distance => {
    const end = {
      x: observer.x + direction.x * distance,
      y: observer.y + direction.y * distance,
      z: observer.z + direction.z * distance,
    };
    magnitude += integrateVisualExtinctionMagnitude(start, end, Math.ceil((distance - lastDistance)/8));
    start = end;
    lastDistance = distance;
    return {
      distance,
      visible: fluxRatioFromMagnitudeDifference(magnitude),
      infrared: fluxRatioFromMagnitudeDifference(INFRARED_EXTINCTION_RATIO * magnitude),
    };
  });
}

/** Mean transmission within a uniformly emitting and absorbing segment.
 * Uses expm1 to retain accuracy when optical depth is close to zero. */
export function meanSegmentTransmission(opticalDepth: number): number {
  if (!Number.isFinite(opticalDepth) || opticalDepth < 0) throw new RangeError("Optical depth must be finite and nonnegative.");
  return opticalDepth < 1e-8 ? 1 - opticalDepth / 2 : -Math.expm1(-opticalDepth) / opticalDepth;
}

export function integrateGalaxyRadiance(
  observerPositionParsec: Vector3,
  unitDirection: Vector3,
  observationMode: ObservationMode = "dark-adapted",
  sampleField: GalacticFieldSampler = sampleGalacticStellarAndDustField,
  light: 'total' | 'diffuse' = 'total',
): GalaxyRadianceResult {
  let previousDistanceParsec = 0;
  let opticalDepthRed = 0;
  let opticalDepthGreen = 0;
  let opticalDepthBlue = 0;
  let radianceRed = 0;
  let radianceGreen = 0;
  let radianceBlue = 0;

  // Rays crossing the thin disc need more samples near its midplane. Sampling
  // uniformly in asinh(z/200) removes the concentric bands that a fixed distance
  // grid creates above/below the disc. Blend continuously into the in-plane grid.
  const verticalWeight=clamp((Math.abs(unitDirection.z)*RAY_LENGTH_PARSEC-500)/1000,0,1);
  const verticalStart=Math.asinh(observerPositionParsec.z/200);
  const verticalEnd=Math.asinh((observerPositionParsec.z+unitDirection.z*RAY_LENGTH_PARSEC)/200);
  const discDistanceEnd = (index: number) => {
    if (index >= RADIANCE_SEGMENTS) return RAY_LENGTH_PARSEC;
    const normalizedEnd = (index + 1) / RADIANCE_SEGMENTS;
    const verticalDistance=verticalWeight>0?(200*Math.sinh(verticalStart+(verticalEnd-verticalStart)*normalizedEnd)-observerPositionParsec.z)/unitDirection.z:0;
    return rayDistanceEnds[index]*(1-verticalWeight)+verticalDistance*verticalWeight;
  };
  // The 4.2 pc nuclear cluster is much narrower than the disc grid. Merge an
  // independent grid around the ray's closest approach; blending the two grids
  // would move samples away from the core and recreate the bright latitude bands.
  const closest = -(observerPositionParsec.x * unitDirection.x +
    observerPositionParsec.y * unitDirection.y + observerPositionParsec.z * unitDirection.z);
  const impact = Math.hypot(observerPositionParsec.x + closest * unitDirection.x,
    observerPositionParsec.y + closest * unitDirection.y, observerPositionParsec.z + closest * unitDirection.z);
  const closestOnRay = clamp(closest, 0, RAY_LENGTH_PARSEC);
  const nuclearVisible = Math.hypot(impact, closest - closestOnRay) < 1500;
  const nuclearScale = Math.hypot(impact, nucleus.halfLight);
  const nuclearStart = Math.asinh(-closest / nuclearScale);
  const nuclearSpan = Math.asinh((RAY_LENGTH_PARSEC - closest) / nuclearScale) - nuclearStart;
  const nuclearDistanceEnd = (index: number) => !nuclearVisible || index >= NUCLEAR_RADIANCE_SEGMENTS - 1
    ? RAY_LENGTH_PARSEC
    : clamp(closest + nuclearScale * Math.sinh(nuclearStart + nuclearSpan * (index + 1) / NUCLEAR_RADIANCE_SEGMENTS), 0, RAY_LENGTH_PARSEC);
  const segment = { direction: unitDirection, length: 0, resolveForeground: closest > 0 && impact < 3 * nucleus.halfLight };
  let discIndex = 0, nuclearIndex = 0;
  let discEnd = discDistanceEnd(discIndex), nuclearEnd = nuclearDistanceEnd(nuclearIndex);

  for (let index = 0; index < RADIANCE_SEGMENTS + NUCLEAR_RADIANCE_SEGMENTS; index += 1) {
    if (previousDistanceParsec >= RAY_LENGTH_PARSEC) break;
    const distanceEndParsec = Math.min(discEnd, nuclearEnd);
    if (discEnd <= distanceEndParsec) discEnd = discDistanceEnd(++discIndex);
    if (nuclearEnd <= distanceEndParsec) nuclearEnd = nuclearDistanceEnd(++nuclearIndex);
    const stepParsec = distanceEndParsec - previousDistanceParsec;
    const distanceMidpointParsec = previousDistanceParsec + stepParsec / 2;
    previousDistanceParsec = distanceEndParsec;
    const position = {
      x: observerPositionParsec.x + unitDirection.x * distanceMidpointParsec,
      y: observerPositionParsec.y + unitDirection.y * distanceMidpointParsec,
      z: observerPositionParsec.z + unitDirection.z * distanceMidpointParsec,
    };
    if (Math.hypot(position.x, position.y) > 24_000 || Math.abs(position.z) > 8_000) {
      continue;
    }
    segment.length = stepParsec;
    const field = sampleField(position, segment);
    const diffuse = light === 'diffuse' ? diffuseFraction(distanceMidpointParsec) : 1;
    const thin = field.thinDiscEmissivity * diffuse;
    const thick = field.thickDiscEmissivity * diffuse;
    const resolvedCluster = light === 'diffuse' && distanceMidpointParsec < clusterShell.far &&
      position.x**2 + position.y**2 + (position.z/nucleus.flattening)**2 < clusterShell.radius**2
      ? (field.clusterEmissivity ?? 0) * resolvedClusterShare(distanceMidpointParsec) : 0;
    const warmEmission = field.barBulgeEmissivity * diffuse + field.nuclearEmissivity - resolvedCluster;
    // Young thin-disc light is bluer, the thick disc is warmer and the old
    // bar/bulge population is ivory rather than a uniform brown wash.
    const emissionRed =
      thin * 0.82 +
      thick * 1.12 +
      warmEmission * 1.14;
    const emissionGreen =
      thin * 0.98 +
      thick * 0.96 +
      warmEmission * 0.98;
    const emissionBlue =
      thin * 1.2 +
      thick * 0.72 +
      warmEmission * 0.76;
    const visualOpticalDepthStep = field.dustRelativeDensity *
      VISUAL_EXTINCTION_PER_PARSEC_AT_SOLAR_MIDPLANE * stepParsec / 1.085736;
    const redStep = visualOpticalDepthStep * (observationMode === "near-infrared" ? 0.16 : 0.76);
    const greenStep = visualOpticalDepthStep * extinctionRatio(observationMode);
    const blueStep = visualOpticalDepthStep * (observationMode === "near-infrared" ? 0.43 : 1.32);
    radianceRed += emissionRed * Math.exp(-opticalDepthRed) * stepParsec * meanSegmentTransmission(redStep);
    radianceGreen += emissionGreen * Math.exp(-opticalDepthGreen) * stepParsec * meanSegmentTransmission(greenStep);
    radianceBlue += emissionBlue * Math.exp(-opticalDepthBlue) * stepParsec * meanSegmentTransmission(blueStep);
    opticalDepthRed += redStep;
    opticalDepthGreen += greenStep;
    opticalDepthBlue += blueStep;
  }

  return {
    red: radianceRed,
    green: radianceGreen,
    blue: radianceBlue,
    visualExtinctionMagnitude: opticalDepthGreen * 1.085736 / extinctionRatio(observationMode),
  };
}

// A fixed response for every observer. The transfer curve acts only on
// received light. Position belongs to the ray calculation, not the detector.
export const CAMERA_RESPONSE = {
  visible: 0.000105, infrared: 0.000043,
  visibleGain: 124, infraredGain: 110,
  redBalance: .89, blueBalance: 1.27,
  neutralChroma: .42, immersiveChroma: 1.85,
  // Retain faint structure in the local sky, even in coarse previews.
  // Below this interval the near-black response stays unchanged.
  toeStart: 0.08, toeEnd: 0.47,
} as const;

export function displayResponse(
  radiance: Pick<GalaxyRadianceResult, 'red' | 'green' | 'blue'>,
  observationMode: ObservationMode,
  colourGrade: GalaxyColourGrade = "observational",
) {
  const exposure =
    observationMode === "near-infrared"
      ? CAMERA_RESPONSE.infrared
      : observationMode === "camera"
      ? CAMERA_RESPONSE.visible
      : observationMode === "dark-adapted"
        ? 0.000028
        : 0.000018;
  const blackPoint =
    observationMode === "near-infrared"
      ? 0.008
      : observationMode === "camera"
        ? 0.006
        : observationMode === "dark-adapted"
          ? 0.004
          : 0.003;
  // Both cameras retain highlight separation along less obscured rays.
  const camera = observationMode === 'camera';
  const channel = (value: number) => {
    if (camera || observationMode === 'near-infrared') {
      const signal = Math.max(0, value * exposure - blackPoint) / (1 - blackPoint);
      return 1 - 1 / Math.sqrt(1 + 2 * signal);
    }
    return clamp((1 - Math.exp(-value * exposure) - blackPoint) / (1 - blackPoint), 0, 1);
  };
  let red = channel(radiance.red * (camera ? CAMERA_RESPONSE.redBalance : 1));
  let green = channel(radiance.green);
  let blue = channel(radiance.blue * (camera ? CAMERA_RESPONSE.blueBalance : 1));
  if (observationMode === "dark-adapted") {
    const luminance = 0.24 * red + 0.66 * green + 0.1 * blue;
    red = 0.08 * red + 0.92 * luminance;
    green = 0.08 * green + 0.92 * luminance;
    blue = 0.08 * blue + 0.92 * luminance;
  }
  if (observationMode === "camera") {
    // A fixed camera white balance, independent of observer position. The
    // input field's three broad bands are not a calibrated detector spectrum.
    const luminance = 0.24 * red + 0.66 * green + 0.1 * blue;
    // A single chroma multiplier leaves the weighted luminance unchanged.
    // With no incident light, neither profile can contribute any new colour.
    const highlights = clamp((luminance - .52) / .22, 0, 1);
    const chroma = colourGrade === 'immersive' ? CAMERA_RESPONSE.immersiveChroma : CAMERA_RESPONSE.neutralChroma;
    // Stop at the gamut edge rather than clipping a channel and changing luma.
    const saturation = Math.min(chroma * (1 - highlights*highlights*(3-2*highlights)),
      luminance / Math.max(1e-8, luminance - Math.min(red, green, blue)),
      (1 - luminance) / Math.max(1e-8, Math.max(red, green, blue) - luminance));
    // Keep broad, low-contrast starlight below the resolved stars. The same
    // monotone response is used at every site, with no camera-facing mask.
    const { toeStart, toeEnd } = CAMERA_RESPONSE;
    const mid = clamp((luminance - toeStart) / (toeEnd - toeStart), 0, 1);
    const gain = .22 + .78 * mid*mid*(3-2*mid);
    red = clamp(gain * (luminance + saturation * (red - luminance)), 0, 1);
    green = clamp(gain * (luminance + saturation * (green - luminance)), 0, 1);
    blue = clamp(gain * (luminance + saturation * (blue - luminance)), 0, 1);
  }
  if (observationMode === "near-infrared") {
    // Keep the three transmission channels distinct. A common toe damps
    // diffuse low-signal light without turning every sightline orange.
    const luma = 0.32 * red + 0.5 * green + 0.18 * blue;
    const mid = clamp((luma - .12) / .44, 0, 1);
    const gain = .3 + .7 * mid * mid * (3 - 2 * mid);
    red = clamp(gain * (luma + .85*(red-luma)) * 1.04, 0, 1);
    green = clamp(gain * (luma + .85*(green-luma)), 0, 1);
    blue = clamp(gain * (luma + .85*(blue-luma)) * .92, 0, 1);
  }
  return { red, green, blue };
}

// All CPU sky paths apply the same instrument response, including the
// pre-integrated solar sky. Exposure and atmosphere are applied afterwards.
export function galaxyPixelWriter(pixels: Uint8ClampedArray, observationMode: ObservationMode, colourGrade: GalaxyColourGrade) {
  const baseNight =
    observationMode === "near-infrared"
      ? [3, 1, 4]
      : observationMode === "camera"
        ? [0, 1, 3]
        : [0, 1, 2];
  const displayGain =
    observationMode === "near-infrared"
      ? CAMERA_RESPONSE.infraredGain
      : observationMode === "camera"
        ? CAMERA_RESPONSE.visibleGain
        : observationMode === "dark-adapted"
          ? 135
          : 105;

  return (pixelOffset: number, radiance: Pick<GalaxyRadianceResult, 'red' | 'green' | 'blue'>) => {
    const response = displayResponse(radiance,observationMode,colourGrade);
    // The finishing curve deepens the gaps between bright stellar clouds.
    // It is fixed in display space, with no ambient light or local exposure.
    let gain = displayGain;
    if (observationMode === 'camera' && colourGrade === 'immersive') {
      const level = .24 * response.red + .66 * response.green + .1 * response.blue;
      const mid = clamp((level - .025) / .685, 0, 1);
      gain *= .48 + .76 * mid * mid * (3 - 2 * mid);
    }
    pixels[pixelOffset] = Math.round(baseNight[0] + gain * response.red ** .78);
    pixels[pixelOffset+1] = Math.round(baseNight[1] + gain * response.green ** .78);
    pixels[pixelOffset+2] = Math.round(baseNight[2] + gain * response.blue ** .78);
    pixels[pixelOffset+3] = 255;
  };
}

export function renderGalaxyRadiancePixels(
  observerPositionParsec: Vector3,
  camera: ViewCamera,
  observationMode: ObservationMode,
  width: number,
  height: number,
  colourGrade: GalaxyColourGrade = "observational",
): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const basis = createCameraBasis(camera);
  const tangentHorizontal = Math.tan(
    (camera.horizontalFieldOfViewDegrees * Math.PI) / 360,
  );
  const tangentVertical = tangentHorizontal * (height / width);
  const writePixel = galaxyPixelWriter(pixels,observationMode,colourGrade);
  for (let y = 0; y < height; y += 1) {
    const normalizedY = 1 - (2 * (y + 0.5)) / height;
    for (let x = 0; x < width; x += 1) {
      const normalizedX = (2 * (x + 0.5)) / width - 1;
      const cameraX = normalizedX * tangentHorizontal;
      const cameraY = normalizedY * tangentVertical;
      const directionLength = Math.hypot(1, cameraX, cameraY);
      const direction = {
        x:
          (basis.forward.x +
            cameraX * basis.right.x +
            cameraY * basis.up.x) /
          directionLength,
        y:
          (basis.forward.y +
            cameraX * basis.right.y +
            cameraY * basis.up.y) /
          directionLength,
        z:
          (basis.forward.z +
            cameraX * basis.right.z +
            cameraY * basis.up.z) /
          directionLength,
      };
      writePixel((y * width + x) * 4, integrateGalaxyRadiance(observerPositionParsec, direction, observationMode, sampleGalacticStellarAndDustField, 'diffuse'));
    }
  }
  return pixels;
}

export function renderGalaxyAllSkyRadiancePixels(
  observerPositionParsec: Vector3,
  observationMode: ObservationMode,
  width: number,
  height: number,
  colourGrade: GalaxyColourGrade = "observational",
  rows?: { start: number; end: number; pixels: Uint8ClampedArray; bands?: Float64Array },
  sampleField: GalacticFieldSampler = sampleGalacticStellarAndDustField,
): Uint8ClampedArray {
  const pixels = rows?.pixels ?? new Uint8ClampedArray(width * height * 4);
  const writePixel = galaxyPixelWriter(pixels,observationMode,colourGrade);
  for (let y = rows?.start ?? 0; y < (rows?.end ?? height); y += 1) {
    const latitudeRadians = Math.PI / 2 - ((y + 0.5) / height) * Math.PI;
    const cosineLatitude = Math.cos(latitudeRadians);
    for (let x = 0; x < width; x += 1) {
      const longitudeRadians = -Math.PI + ((x + 0.5) / width) * 2 * Math.PI;
      const direction = {
        x: cosineLatitude * Math.cos(longitudeRadians),
        y: cosineLatitude * Math.sin(longitudeRadians),
        z: Math.sin(latitudeRadians),
      };
      const index = y * width + x;
      const light = integrateGalaxyRadiance(observerPositionParsec, direction, observationMode, sampleField, 'diffuse');
      if (rows?.bands) {
        rows.bands[index*3] = light.red;
        rows.bands[index*3+1] = light.green;
        rows.bands[index*3+2] = light.blue;
      }
      writePixel(index*4, light);
    }
  }
  return pixels;
}

export function projectGalacticAllSkyPixelsToView(
  allSkyPixels: Uint8ClampedArray,
  allSkyWidth: number,
  allSkyHeight: number,
  camera: ViewCamera,
  viewWidth: number,
  viewHeight: number,
  lens: LensView | null = null,
): Uint8ClampedArray {
  const viewPixels = new Uint8ClampedArray(viewWidth * viewHeight * 4);
  const basis = createCameraBasis(camera);
  const tangentHorizontal = Math.tan(
    (camera.horizontalFieldOfViewDegrees * Math.PI) / 360,
  );
  const tangentVertical = tangentHorizontal * (viewHeight / viewWidth);
  for (let y = 0; y < viewHeight; y += 1) {
    const normalizedY = 1 - (2 * (y + 0.5)) / viewHeight;
    for (let x = 0; x < viewWidth; x += 1) {
      const normalizedX = (2 * (x + 0.5)) / viewWidth - 1;
      const cameraX = normalizedX * tangentHorizontal;
      const cameraY = normalizedY * tangentVertical;
      const directionLength = Math.hypot(1, cameraX, cameraY);
      const directionX =
        (basis.forward.x +
          cameraX * basis.right.x +
          cameraY * basis.up.x) /
        directionLength;
      const directionY =
        (basis.forward.y +
          cameraX * basis.right.y +
          cameraY * basis.up.y) /
        directionLength;
      const directionZ =
        (basis.forward.z +
          cameraX * basis.right.z +
          cameraY * basis.up.z) /
        directionLength;
      const direction=lensedBackgroundDirection({x:directionX,y:directionY,z:directionZ},lens);
      if(!direction){viewPixels[(y*viewWidth+x)*4+3]=255;continue;}
      const longitudeRadians = Math.atan2(direction.y, direction.x);
      const latitudeRadians = Math.asin(clamp(direction.z, -1, 1));
      const sourceX =
        ((longitudeRadians + Math.PI) / (2 * Math.PI)) * allSkyWidth - 0.5;
      const sourceY =
        ((Math.PI / 2 - latitudeRadians) / Math.PI) * allSkyHeight - 0.5;
      const x0 = ((Math.floor(sourceX) % allSkyWidth) + allSkyWidth) % allSkyWidth;
      const x1 = (x0 + 1) % allSkyWidth;
      const y0 = clamp(Math.floor(sourceY), 0, allSkyHeight - 1);
      const y1 = clamp(y0 + 1, 0, allSkyHeight - 1);
      const mixX = sourceX - Math.floor(sourceX);
      const mixY = sourceY - Math.floor(sourceY);
      const targetOffset = (y * viewWidth + x) * 4;
      for (let channelIndex = 0; channelIndex < 4; channelIndex += 1) {
        const topLeft = allSkyPixels[(y0 * allSkyWidth + x0) * 4 + channelIndex];
        const topRight = allSkyPixels[(y0 * allSkyWidth + x1) * 4 + channelIndex];
        const bottomLeft = allSkyPixels[(y1 * allSkyWidth + x0) * 4 + channelIndex];
        const bottomRight = allSkyPixels[(y1 * allSkyWidth + x1) * 4 + channelIndex];
        const top = topLeft + (topRight - topLeft) * mixX;
        const bottom = bottomLeft + (bottomRight - bottomLeft) * mixX;
        viewPixels[targetOffset + channelIndex] = Math.round(
          top + (bottom - top) * mixY,
        );
      }
    }
  }
  return viewPixels;
}
