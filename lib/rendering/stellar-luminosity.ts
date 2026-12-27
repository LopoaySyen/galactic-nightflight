// The large-scale tracers sample the whole galaxy. They cannot also resolve
// ordinary stars in the first few tens of parsecs. Use a volume-limited
// luminosity function for these stars; never replicate the Sun's sky.
// Mv, stars per 20 pc sphere, main-sequence fraction, indicative MS Teff,
// outer sampling radius (pc). Mv 0..3: Flynn et al. 2006, table 3. The
// fainter bins use local counts in the bundled bright + nearby catalogues.
// The rarer luminous tail and the compact nucleus have their own tracers.
export const bands = [
  [0,  3.3, 1.7/3.3,   10600, 225],
  [1, 11.3, 6.1/11.3,   9000, 150],
  [2, 16.7, 14.3/16.7,  7700, 108],
  [3, 35.3, 30.9/35.3,  6750,  78],
  [4, 54.5, 1,           6100,  55],
  [5, 80.4, 1,           5700,  40],
  [6,  192, 1,           5100,  26],
] as const;
export const sphere20 = 4 * Math.PI / 3 * 20**3;
export const smooth = (v:number) => v <= 0 ? 0 : v >= 1 ? 1 : v*v*(3-2*v);

// Integrate only unresolved light into the diffuse image. Normalise the
// expected V-band luminosity of each bin by the local volume luminosity
// density (Flynn et al. 2006, section 3). The same radius taper is used for
// the point lights. This is a population average, not per-star subtraction.
export const lightShares = bands.map(([mv,count,,,radius]) => ({
  radius,
  share: count * 10**(.4*(4.82-mv)) / (sphere20 * .056),
}));

export function diffuseFraction(distance:number) {
  if (distance >= bands[0][4]) return 1;
  let diffuse = 1;
  for (const {radius,share} of lightShares) {
    if (distance >= radius) break;
    diffuse -= share * smooth((radius-distance)/(.25*radius));
  }
  return diffuse;
}
