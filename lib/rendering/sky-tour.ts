import { minFieldDegrees } from './projection.ts';
import { deepSkyTargetsById } from "./sky-object-catalog.ts";
import { resolveQuickView } from "./quick-view.ts";
import type { Vector3 } from "../physics/vector.ts";

/** These stops are viewing directions, not changes to the observer's orbit. */
const itinerary = [
  ["m42", "猎户座大星云", "Orion Nebula", "从中央最亮的区域向外看，暗尘把发光的云气分成了几道弧。", "Follow the dark lanes as they split the glowing gas around the bright core."],
  ["m45", "昴星团", "Pleiades", "先找最亮的几颗星，再看它们周围淡蓝色的尘埃。", "Find the brightest stars, then trace the faint blue dust around them."],
  ["helix", "螺旋星云", "Helix Nebula", "恒星晚年抛出的气体围成一圈，中间留下一片透亮的蓝。", "Gas shed by an ageing star forms a luminous ring around a blue interior."],
  ["carina", "船底座星云", "Carina Nebula", "沿着明暗交界处看，尘埃的轮廓像一座座山峰。", "Look along the edges of the bright gas for peaks of silhouetted dust."],
  ["omega-centauri", "半人马座欧米茄星团", "Omega Centauri", "越靠近中心，密集的星点越难一颗颗分辨。", "See how the stars crowd together until their light blends at the centre."],
  ["m31", "仙女座星系", "Andromeda Galaxy", "目光从明亮的核球移向两侧，找一找沿盘面延伸的暗带。", "Move outwards from the bright bulge and look for lanes of dust along the disc."],
  ["m51", "涡状星系", "Whirlpool Galaxy", "沿着旋臂绕一圈，看看它如何伸向身旁的小星系。", "Follow a spiral arm as it reaches towards the smaller companion galaxy."],
  ["molten-ring", "熔融环", "Molten Ring", "前景星系团弯曲了远处星系的光路，把它的像拉成一段弧。", "A foreground cluster bends light from a distant galaxy, stretching its image into an arc."],
] as const;

export const tourStops = itinerary.map(([id, zh, en, noteZh, noteEn]) => ({
  id, name: { zh, en }, note: { zh: noteZh, en: noteEn },
  image: deepSkyTargetsById.get(id)!.image!,
}));

export function stationCamera(index: number, eye: Vector3, aspect: number) {
  const { image } = tourStops[index];
  const p = image.positionParsec;
  const direction = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
  const distance = Math.hypot(direction.x, direction.y, direction.z);
  const diameter = Math.max(image.majorPhysicalDiameterParsec, image.minorPhysicalDiameterParsec);
  // The fading photo edges can extend just beyond the narrow edge of the frame.
  const framing: Record<string, number> = { helix: .54, m31: .59, m51: 1.44, 'molten-ring': .78 };
  const span = diameter * (framing[tourStops[index].id] ?? 1) * Math.max(1, aspect * .82);
  const degrees = 360 / Math.PI * Math.atan2(span, 2 * distance);
  const view = { azimuthDegrees: 0, elevationDegrees: 0, horizontalFieldOfViewDegrees: Math.max(minFieldDegrees, Math.min(120, degrees)) };
  if (!distance) return view;
  const { camera } = resolveQuickView(direction, view, { x: 0, y: 0, z: 1 }, false);
  return { ...camera, horizontalFieldOfViewDegrees: view.horizontalFieldOfViewDegrees };
}
