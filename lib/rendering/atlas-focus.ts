import { minFieldDegrees } from './projection.ts';
import type { Vector3 } from '../physics/vector.ts';
import type { ViewCamera } from './contracts.ts';
import type { DeepSkyTarget } from './sky-object-catalog.ts';
import { resolveQuickView } from './quick-view.ts';

/** Frame the target from the observing site, not from a lens we just left.
 * Work in tangent space so a second press enlarges the image even at wide angles. */
export function frameAtlasTarget(
  source: DeepSkyTarget, eye: Vector3, current: ViewCamera, zenith: Vector3,
  atmosphere: boolean, sunAltitude: number, aspect: number, magnify = false,
) {
  const p = source.positionParsec;
  const direction = { x:p.x-eye.x, y:p.y-eye.y, z:p.z-eye.z };
  const distance = Math.hypot(direction.x,direction.y,direction.z);
  if (distance < 1e-6) return null;
  const target = resolveQuickView(direction,current,zenith,atmosphere);
  const object = source.image ?? source.galaxy;
  const span = Math.max(object?.majorPhysicalDiameterParsec ?? 1,object?.minorPhysicalDiameterParsec ?? 0);
  const halfTangent = span * Math.max(1,aspect) / (2*distance);
  const fit = halfTangent / (magnify ? .94 : .58);
  const previous = Math.tan(current.horizontalFieldOfViewDegrees * Math.PI / 360);
  const zoom = magnify ? Math.min(fit,previous*.66) : fit;
  const degrees = Math.max(minFieldDegrees, Math.min(120,360/Math.PI*Math.atan(zoom)));
  return {
    camera: { ...target.camera, horizontalFieldOfViewDegrees: degrees },
    switchToSpace: target.switchToSpace || (atmosphere && !!source.image && sunAltitude > -9),
    atLimit: degrees === minFieldDegrees,
  };
}
