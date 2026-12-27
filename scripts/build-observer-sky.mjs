// Regenerate after changes to the physical field, point population or extinction.
// Neither file includes a camera transform, atmosphere, exposure or artistic grade.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { integrateGalaxyRadiance } from '../lib/rendering/galaxy-radiance.ts';
import { prepareGalaxyPointSources } from '../lib/rendering/galaxy-star-renderer.ts';
import { SOLAR_TRACERS_PATH, SOLAR_ORIGIN, packStarVertices } from '../lib/rendering/stellar-buffer.ts';
import { SOLAR_BANDS_PATH, SOLAR_WIDTH, SOLAR_HEIGHT, writeSolarRow } from '../lib/rendering/solar-radiance.ts';

import { DUST_GRIDS, installDustSurveys } from '../lib/rendering/dust-surveys.ts';

installDustSurveys(gunzipSync(await readFile(new URL('../public'+DUST_GRIDS.path,import.meta.url))));

async function save(path, data) {
  const encoded = gzipSync(new Uint8Array(data.buffer), {level: 9});
  await writeFile(new URL('../public'+path,import.meta.url), encoded);
  console.log(path, data.byteLength, 'bytes, gzip',encoded.byteLength);
}

if(!process.argv.includes('--bands-only')){
  const { modelPopulationEmitters } = await import('../lib/rendering/model-star-catalog.ts');
  // The renderer's faintest cut is 12.4 mag. Include a full extra magnitude
  // during the hand-off to the live model when playback begins.
  const visible = prepareGalaxyPointSources(modelPopulationEmitters,SOLAR_ORIGIN,16.5,0)
    .filter(star=>star.apparentVisualMagnitude<=13.4);
  await save(SOLAR_TRACERS_PATH,packStarVertices(visible,SOLAR_ORIGIN));
}
if (!process.argv.includes('--points-only')) {
  const bands=new Uint16Array(SOLAR_WIDTH*SOLAR_HEIGHT*3);
  const azimuth=Array.from({length:SOLAR_WIDTH},(_,x)=>(2*(x+.5)/SOLAR_WIDTH-1)*Math.PI);
  const xs=azimuth.map(Math.cos), ys=azimuth.map(Math.sin);
  for(let y=0;y<SOLAR_HEIGHT;y++){
    const lat=Math.PI*(.5-(y+.5)/SOLAR_HEIGHT),cos=Math.cos(lat),z=Math.sin(lat);
    writeSolarRow(bands,y,x=>integrateGalaxyRadiance(SOLAR_ORIGIN, {x:cos*xs[x],y:cos*ys[x],z},'camera',undefined,'diffuse'));
    if((y+1)%128===0)console.log('Rays', y+1,'/',SOLAR_HEIGHT);
  }
  await save(SOLAR_BANDS_PATH,bands);
}
