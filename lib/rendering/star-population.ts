import type { PointSourceSample } from "./contracts.ts";

export const THIN_DISC_COUNT = 122_880;
export const THICK_DISC_COUNT = 24_576;
export const BAR_AND_BULGE_COUNT = 24_576;
export const NUCLEAR_COMPONENT_COUNT = 8_192;
export const HALO_COUNT = 4_096;

export const modelStarCount = THIN_DISC_COUNT + THICK_DISC_COUNT + BAR_AND_BULGE_COUNT + NUCLEAR_COMPONENT_COUNT + HALO_COUNT;

/** A magnitude-selected solar catalogue is not a spatial density census.
 * Keep prominent real anchors, nearby stars and a searched target everywhere.
 * The fainter naked-eye catalogue is blended locally by the point preparation.
 */
export function observedRenderingAnchors(stars: readonly PointSourceSample[], selectedId?: string | null) {
  return stars.flatMap(source => {
    if (source.id === selectedId || source.observedData?.catalog === 'nearby-simbad') return [source];
    const magnitude = source.observedData?.referenceApparentMagnitude ?? Infinity;
    if (source.observedData?.catalog === 'gaia-dr3' || magnitude > 6.5) return [];
    return [magnitude <= 3.5 ? source : {...source, solarNeighbourhoodOnly: true}];
  });
}
