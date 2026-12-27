import type { PointSourceSample } from "./contracts.ts";

const HEADER_BYTES = 16;
const EXPECTED_MAGIC = "G3B6D001";

export function openGaiaBrightStarCatalog(buffer: ArrayBuffer) {
  if (buffer.byteLength < HEADER_BYTES) throw new RangeError("Gaia catalogue header is missing.");
  const bytes = new Uint8Array(buffer, 0, 8);
  const magic = String.fromCharCode(...bytes);
  if (magic !== EXPECTED_MAGIC) throw new RangeError("Gaia catalogue magic is invalid.");
  const view = new DataView(buffer);
  const sourceCount = view.getUint32(8, true);
  const floatsPerSource = view.getUint32(12, true);
  if (floatsPerSource !== 9) throw new RangeError("Gaia catalogue record layout is unsupported.");
  const expectedBytes = HEADER_BYTES + sourceCount * floatsPerSource * 4;
  if (buffer.byteLength !== expectedBytes) throw new RangeError("Gaia catalogue byte length is invalid.");

  const values = new Float32Array(buffer, HEADER_BYTES);
  const distanceAt = (offset: number) => Math.hypot(values[offset]+8277, values[offset+1], values[offset+2]);
  // Row identifiers start at one. A lookup reads just nine numbers, preserving
  // the original binary precision and the catalogue's local numbering.
  const row = (number: number, details = true): PointSourceSample | undefined => {
    if (!Number.isInteger(number) || number < 1 || number > sourceCount) return;
    const offset = (number - 1) * floatsPerSource;
    const distanceParsec = distanceAt(offset);
    if (!(distanceParsec > 0)) return;
    const data = values.subarray(offset,offset+floatsPerSource);
    if (!data.every(Number.isFinite)) return;
    return {
      id: `gaia-dr3-bright-${number}`,
      positionParsec: { x: data[0], y: data[1], z: data[2] },
      velocityKilometresPerSecond: { x: data[3], y: data[4], z: data[5] },
      absoluteVisualMagnitude: data[6],
      effectiveTemperatureKelvin: data[7],
      referenceVisualExtinctionMagnitude: data[8],
      role: "observed-bright-star",
      sourceCatalog: "Gaia Data Release 3 bright six-dimensional sample",
      observedData: details ? {
        catalog: "gaia-dr3",
        referenceDistanceParsec: distanceParsec,
        referenceApparentMagnitude: data[6] + 5 * Math.log10(distanceParsec / 10),
        temperatureMethod: "catalogue-or-colour",
        measuredVelocity: true,
      } : undefined,
    };
  };
  const magnitudes = () => {
    const result = new Float32Array(sourceCount);
    for (let i=0; i<sourceCount; i++) {
      const offset = i*floatsPerSource;
      result[i] = values[offset+6] + 5*Math.log10(distanceAt(offset)/10);
    }
    return result;
  };
  return {sourceCount, row, magnitudes, buffer};
}

export function parseGaiaBrightStarCatalog(buffer: ArrayBuffer): PointSourceSample[] {
  const catalogue = openGaiaBrightStarCatalog(buffer);
  const stars: PointSourceSample[] = [];
  for (let i=1; i<=catalogue.sourceCount; i++) {
    const star = catalogue.row(i);
    if (star) stars.push(star);
  }
  return stars;
}
