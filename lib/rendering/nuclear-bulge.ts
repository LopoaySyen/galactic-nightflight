import type { Vector3 } from "../physics/vector.ts";

// Double exponential NSD (Sormani et al. 2022), oblate Plummer approximation
// to the central cluster (Schödel et al. 2014). Lengths are in parsecs.
const radial = 88.6, height = 28.4, halfLight = 4.2, flattening = .71;
const clusterMass = 2.5e7;
const massRatio = clusterMass / 1.05e9;
// Keep the integrated light of the old nuclear disc. Multiplying both
// densities by their volumes gives the mass ratio at equal light per mass.
const discPeak = 54 * 210 ** 2 * 43 / (radial ** 2 * height);
const clusterPeak = discPeak * 3 * radial ** 2 * height * massRatio / (halfLight ** 3 * flattening);
export const nucleus = { radial, height, halfLight, flattening, discPeak, clusterPeak,
  clusterMass, clusterFraction: massRatio / (1 + massRatio) } as const;

export function clusterLight(p: Vector3) {
  const q = 1 + (p.x*p.x + p.y*p.y + (p.z / flattening) ** 2) / (halfLight * halfLight);
  return clusterPeak / (q * q * Math.sqrt(q));
}

export function discLight(p: Vector3, radius = Math.hypot(p.x, p.y)) {
  return discPeak * Math.exp(-radius / radial - Math.abs(p.z) / height);
}

// Rendering split between the smooth field and the sampled stars, not an
// extra emitting population. Both use the same taper on source distance.
export const clusterShell = { radius: 36, near: 14, far: 90, pointShare: .985 } as const;
export function resolvedClusterShare(distance: number) {
  const { near, far, pointShare } = clusterShell;
  const t = Math.min(1, Math.max(0, (far - distance) / (far - near)));
  return pointShare * t * t * (3 - 2*t);
}
