import type { Vector3 } from "../physics/vector.ts";
import type { ViewCamera } from "./contracts.ts";
import { createCameraBasis } from "./projection.ts";
import { galacticToFrame, type LocalFrame } from "./local-frame.ts";
import { normalizeVector } from "../physics/vector.ts";

/** Point at the real 3-D target. A blocked direction is viewed from space,
 * never silently replaced with a different patch of sky above the horizon. */
export function resolveQuickView(direction: Vector3, current: ViewCamera, zenith: Vector3, hasAtmosphere: boolean) {
  const unit = normalizeVector(direction);
  const altitudeDegrees = Math.asin(Math.max(-1,Math.min(1,
    unit.x*zenith.x+unit.y*zenith.y+unit.z*zenith.z))) * 180 / Math.PI;
  return {
    camera: { azimuthDegrees: ((Math.atan2(unit.y,unit.x)*180/Math.PI)%360+360)%360,
      elevationDegrees: Math.asin(unit.z)*180/Math.PI,
      // A previously very wide field should not turn a target shortcut into
      // a mostly-ground view even when its centre is technically visible.
      horizontalFieldOfViewDegrees: Math.min(current.horizontalFieldOfViewDegrees,82) },
    switchToSpace: hasAtmosphere && altitudeDegrees < 8,
    altitudeDegrees,
  };
}

/** Turn the camera in the plane of the horizon. When frames differ, the
 * instrument stays on the ground as Earth rotates under the celestial sphere. */
export function turnInLocalFrame(current: ViewCamera, frame: LocalFrame, horizontal: number, vertical: number, next: LocalFrame = frame): ViewCamera {
  const local = galacticToFrame(createCameraBasis(current).forward, frame);
  const longitude = Math.atan2(local.y, local.x) + horizontal * Math.PI / 180;
  const elevation = Math.atan2(local.z, Math.hypot(local.x,local.y)) * 180 / Math.PI;
  const latitude = (vertical ? Math.max(-89.9,Math.min(89.9,elevation+vertical)) : elevation) * Math.PI / 180;
  const x = Math.cos(longitude)*Math.cos(latitude);
  const y = Math.sin(longitude)*Math.cos(latitude);
  const z = Math.sin(latitude);
  const direction = (axis: keyof Vector3) => x*next.xAxis[axis]+y*next.yAxis[axis]+z*next.zenith[axis];
  const gx=direction('x'), gy=direction('y');
  return {
    azimuthDegrees: Math.atan2(gy,gx)*180/Math.PI,
    elevationDegrees: Math.atan2(direction('z'),Math.hypot(gx,gy))*180/Math.PI,
    horizontalFieldOfViewDegrees: current.horizontalFieldOfViewDegrees,
  };
}
