import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { SOLAR_BANDS_PATH, decodeSolarBands, solarRadianceAt, SOLAR_WIDTH, SOLAR_HEIGHT } from '../lib/rendering/solar-radiance.ts';
import { SOLAR_ORIGIN, packStarVertices, SOLAR_TRACERS_PATH, atSolarOrigin } from '../lib/rendering/stellar-buffer.ts';
import { galaxyPixelWriter, displayResponse, integrateGalaxyRadiance } from '../lib/rendering/galaxy-radiance.ts';
import { prepareGalaxyPointSources } from '../lib/rendering/galaxy-star-renderer.ts';
import { StellarEngine } from '../lib/rendering/stellar-engine.ts';
import { applyAtmosphereToViewPixels } from '../lib/rendering/planet-atmosphere.ts';

import { DUST_GRIDS, installDustSurveys } from '../lib/rendering/dust-surveys.ts';

installDustSurveys(new Uint8Array(await asset(DUST_GRIDS.path)));

async function asset(path) {
  const bytes = gunzipSync(await readFile(new URL('../public'+path,import.meta.url)));
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
}

test('optical atlas preserves diffuse three-band radiance at poles, disc, seam and bulge', async () => {
  const bands=decodeSolarBands(await asset(SOLAR_BANDS_PATH));
  for (const y of [0,150,447,502,511,512,549,707,SOLAR_HEIGHT-1]) {
    for (const x of [0,1,403,997,1023,1024,1025,1180,1600,SOLAR_WIDTH-1]) {
      const theta = 2*Math.PI*((x+.5)/SOLAR_WIDTH-.5), phi = Math.PI*(.5-(y+.5)/SOLAR_HEIGHT);
      const live = integrateGalaxyRadiance(SOLAR_ORIGIN,{x:Math.cos(phi)*Math.cos(theta), y:Math.cos(phi)*Math.sin(theta), z:Math.sin(phi)},'camera',undefined,'diffuse');
      const saved = solarRadianceAt(bands,y*SOLAR_WIDTH+x);
      for (const band of ['red','green','blue']) {
        assert.ok(Math.abs(saved[band]-live[band])/(1+live[band])<.00015,[x,y,band].join(','));
      }
    }
  }
  assert.equal(atSolarOrigin({...SOLAR_ORIGIN,y:1e-6}),false);
});

test('packed epoch stars reproduce all visible model sources including one magnitude of headroom', async () => {
  const {modelPopulationEmitters} = await import('../lib/rendering/model-star-catalog.ts');
  const live = prepareGalaxyPointSources(modelPopulationEmitters,SOLAR_ORIGIN,13.4,0)
    .filter(star=>star.apparentVisualMagnitude<=13.4);
  // This is the simulated tail alone. Gaia and the bright-star catalogue
  // are loaded separately. Pin both sides of the actual 12.4 magnitude cut.
  const visible = live.filter(star=>star.apparentVisualMagnitude<=12.4);
  assert.equal(visible.length,3543);
  assert.equal(live.length-visible.length,2512);
  const packed = new Float32Array(await asset(SOLAR_TRACERS_PATH));
  assert.deepEqual(packed,packStarVertices(live,SOLAR_ORIGIN));

  // Node workers have no HTTP assets. This also checks the dynamic fallback
  // against the uncapped rays and the shipped solar vertices bit for bit.
  const engine=new StellarEngine();
  engine.setCatalogue([],true);
  const request={id:1,position:SOLAR_ORIGIN,timeYears:0,mode:'camera',grade:'observational',width:384,catalogueVersion:1};
  assert.deepEqual((await engine.prepare(request)).vertices,packed);
  const position={x:-3500,y:490,z:-72}, timeYears=7650;
  const full=prepareGalaxyPointSources(modelPopulationEmitters,position,13.4,timeYears)
    .filter(star=>star.apparentVisualMagnitude<=13.4);
  const moved=await engine.prepare({...request,id:2,position,timeYears});
  const distant=packStarVertices(full,position);
  assert.deepEqual(moved.vertices.subarray(-distant.length),distant);
  assert.ok(moved.vertices.length>distant.length, 'resolved foreground is stored separately from the global tracers');
});

test('camera enhancement adds no pedestal or ambient blue light and keeps midtone luminance', () => {
  const luminance = s => .24*s.red+.66*s.green+.1*s.blue;
  for (const v of [0,150,1200,3400,9500,18000]) {
    const light={red:v*1.2,green:v,blue:v*.75};
    const normal=displayResponse(light,'camera','observational');
    const enhanced=displayResponse(light,'camera','immersive');
    assert.ok(Math.abs(luminance(normal)-luminance(enhanced))<1e-8);
    if (!v) assert.deepEqual(enhanced,{red:0,green:0,blue:0});
  }
  const blackSky=elevationDegrees=>applyAtmosphereToViewPixels(new Uint8ClampedArray([0,0,0,255]),
    {azimuthDegrees:0,elevationDegrees,horizontalFieldOfViewDegrees:75},{x:0,y:0,z:1},{x:0,y:0,z:-1},-30,'earth-clear','camera',1,1);
  assert.ok(Math.max(...blackSky(5).slice(0,3))<=2);
  assert.ok(Math.max(...blackSky(80).slice(0,3))<=1);
});

test('the camera shoulder approaches neutral white and never reverses with increasing radiance', () => {
  let previous=0;
  let midBright;
  for (let k=1;k<=300;k++) {
    const flux=k*500;
    const s=displayResponse({red:flux,green:flux,blue:flux},'camera','immersive');
    const level=.24*s.red+.66*s.green+.1*s.blue;
    assert.ok(level>=previous);
    previous=level;
    if (k===100) midBright=level;
    if (k===300) {
      assert.ok(Math.abs(s.blue-s.red)<.002);
      assert.ok(level-midBright>.1, 'bright band still has highlight detail');
    }
  }
});

test('a measured star can brighten across the selection threshold after leaving its reference dust column',()=>{
  const star={id:'dust-anchor',role:'observed-bright-star',positionParsec:{x:-3277,y:0,z:0},
    absoluteVisualMagnitude:1,effectiveTemperatureKelvin:5400};
  // Both rays are 5 kpc long. The second one arrives from above the disc.
  const side={x:-3277,y:0,z:5000};
  assert.equal(prepareGalaxyPointSources([star],SOLAR_ORIGIN,14).length,0);
  const [relocated]=prepareGalaxyPointSources([star],side,14);
  assert.ok(relocated.apparentVisualMagnitude<14);
  assert.equal(relocated.distanceParsec,5000);
});

test('daylight brightens a long atmospheric path while a dark horizon stays dark',()=>{
  const sample=(elevationDegrees,sunAltitudeDegrees,atmosphere='earth-clear')=>{
    const sun=sunAltitudeDegrees*Math.PI/180;
    return applyAtmosphereToViewPixels(new Uint8ClampedArray([0,0,0,255]),
      {azimuthDegrees:90,elevationDegrees,horizontalFieldOfViewDegrees:75},
      {x:0,y:0,z:1},{x:Math.cos(sun),y:0,z:Math.sin(sun)},sunAltitudeDegrees,atmosphere,'camera',1,1);
  };
  const horizon=sample(3,35), zenith=sample(85,35);
  assert.ok(horizon[0]>zenith[0] && horizon[1]>zenith[1]);
  assert.ok(horizon[2]-horizon[0] < zenith[2]-zenith[0]);
  assert.ok(sample(3,-20)[0]<3);
  assert.ok(sample(82,-6)[2]>sample(82,-12)[2] && sample(82,-12)[2]>sample(82,-18)[2]);
  assert.equal(sample(3,35,'space')[0],0);
});

test('switching colour profiles changes low-contrast camera light without lifting black or changing other bands',()=>{
  const rgb=(source,grade,band='camera')=>{
    const target=new Uint8ClampedArray(4);
    galaxyPixelWriter(target,band,grade)(0,source);
    return [...target.slice(0,3)];
  };
  const empty={red:0,green:0,blue:0};
  const light={red:5100,green:3700,blue:2200};
  assert.deepEqual(rgb(empty,'immersive'),rgb(empty,'observational'));
  for(const band of ['naked-eye','dark-adapted','near-infrared']) {
    assert.deepEqual(rgb(light,'immersive',band),rgb(light,'observational',band));
  }
  const a=rgb(light,'observational'), b=rgb(light,'immersive');
  assert.ok(b[1]<a[1]-5);
  // Colour separates in midtones, while the fainter patch stays dark.
  const midtone={red:10200,green:7400,blue:4400};
  const neutral=rgb(midtone,'observational'), vivid=rgb(midtone,'immersive');
  assert.ok(vivid[0]-vivid[2]>neutral[0]-neutral[2]+5);
  for(const grade of ['observational','immersive']) {
    let previous=0;
    for(let n=0;n<100000;n+=100) {
      const [r,g,b]=rgb({red:n,green:n,blue:n},grade);
      const sum=r+g+b;
      assert.ok(sum>=previous-1, 'no false brightness reversals');
      previous=sum;
    }
  }
});
