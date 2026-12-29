import {
  crossProduct,
  dotProduct,
  normalizeVector,
  type Vector3,
} from "../physics/vector.ts";
import type { ViewCamera } from "./contracts.ts";

// From M87 even the Helix spans only ~0.00001°. Leave several zoom steps
// after framing it, as well as the normal Galactic observing range.
export const minFieldDegrees = .000001;
export const maxFieldDegrees = 140;

export function fieldLabel(value:number) {
  return value.toFixed(value<.001?Math.min(7,1-Math.floor(Math.log10(value))):value<.1 ? 3 : value<1 ? 2 : value<10 ? 1 : 0)+'°';
}

export interface CameraBasis {
  forward: Vector3;
  right: Vector3;
  up: Vector3;
}

export interface PerspectiveProjection {
  visible: boolean;
  canvasX: number;
  canvasY: number;
  forwardCosine: number;
}

const degreesToRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function createCameraBasis(camera: ViewCamera): CameraBasis {
  const azimuth = degreesToRadians(camera.azimuthDegrees);
  const elevation = degreesToRadians(camera.elevationDegrees);
  const cosineElevation = Math.cos(elevation);

  const basis = {
    forward: {
      x: cosineElevation * Math.cos(azimuth),
      y: cosineElevation * Math.sin(azimuth),
      z: Math.sin(elevation),
    },
    // We look out from inside the celestial sphere. Screen right is
    // forward × up. With north up, increasing celestial east is on the left.
    right: { x: Math.sin(azimuth), y: -Math.cos(azimuth), z: 0 },
    up: {
      x: -Math.sin(elevation) * Math.cos(azimuth),
      y: -Math.sin(elevation) * Math.sin(azimuth),
      z: Math.cos(elevation),
    },
  };
  if (camera.upDirection) {
    const zenith = camera.upDirection;
    const forward = basis.forward;
    const right = crossProduct(forward, zenith);
    if (Math.hypot(right.x,right.y,right.z) > 1e-6) {
      basis.right = normalizeVector(right);
      basis.up = crossProduct(basis.right, forward);
    }
  }
  return basis;
}

export function projectDirectionPerspective(
  unitDirection: Vector3,
  camera: ViewCamera,
  canvasWidth: number,
  canvasHeight: number,
): PerspectiveProjection {
  if (!(canvasWidth > 0) || !(canvasHeight > 0)) {
    throw new RangeError("Canvas dimensions must be positive.");
  }
  if (
    !(camera.horizontalFieldOfViewDegrees > 0) ||
    !(camera.horizontalFieldOfViewDegrees < 180)
  ) {
    throw new RangeError("Horizontal field of view must be between 0 and 180 degrees.");
  }

  return createPerspectiveProjector(camera, canvasWidth, canvasHeight)(unitDirection);
}

/** Reuse the camera basis and lens factors for an entire catalogue. */
export function createPerspectiveProjector(camera: ViewCamera, canvasWidth: number, canvasHeight: number) {
  const basis = createCameraBasis(camera);
  const tangentHorizontal = Math.tan(degreesToRadians(camera.horizontalFieldOfViewDegrees / 2));
  const tangentVertical = tangentHorizontal * canvasHeight / canvasWidth;
  return (unitDirection: Vector3): PerspectiveProjection => {
  const direction = normalizeVector(unitDirection);
  const forwardCosine = dotProduct(direction, basis.forward);
  if (forwardCosine <= 0) {
    return {
      visible: false,
      canvasX: Number.NaN,
      canvasY: Number.NaN,
      forwardCosine,
    };
  }

  const normalizedX =
    dotProduct(direction, basis.right) / (forwardCosine * tangentHorizontal);
  const normalizedY =
    dotProduct(direction, basis.up) / (forwardCosine * tangentVertical);
  const visible = Math.abs(normalizedX) <= 1 && Math.abs(normalizedY) <= 1;

  return {
    visible,
    canvasX: ((normalizedX + 1) / 2) * canvasWidth,
    canvasY: ((1 - normalizedY) / 2) * canvasHeight,
    forwardCosine,
  };
  };
}
