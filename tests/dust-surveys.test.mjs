import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createCameraBasis } from '../lib/rendering/projection.ts';
import { SOLAR_ORIGIN as sun } from '../lib/rendering/stellar-buffer.ts';
import { dustCoverage, installDustSurveys, surveyedDensity, DUST_GRIDS } from '../lib/rendering/dust-surveys.ts';
import { integrateVisualExtinctionMagnitude as av, integrateGalaxyRadiance,
  sampleGalacticDustDensity, sampleGalacticStellarAndDustField, sightlineTransmission,
  renderGalaxyAllSkyRadiancePixels, thinDiscLight, spiralArmField } from '../lib/rendering/galaxy-radiance.ts';
import { prepareGalaxyPointSources } from '../lib/rendering/galaxy-star-renderer.ts';
import { GALAXY_FIELD_CACHE, createGalacticFieldCache } from '../lib/rendering/galaxy-field-cache.ts';

const unpack = async path => gunzipSync(await readFile(new URL('../public'+path,import.meta.url)));
const data = await unpack(DUST_GRIDS.path);
const eye = {x:-3244.0414759888235,y:0,z:0};
const centre = {x:0,y:0,z:0};
const direction = (azimuthDegrees,elevationDegrees) =>
  createCameraBasis({azimuthDegrees,elevationDegrees,horizontalFieldOfViewDegrees:86}).forward;

test('missing survey falls back to the analytic disc and late installation refreshes measured sources', () => {
  assert.equal(surveyedDensity(eye, 7),7);
  assert.equal(dustCoverage(eye,direction(0,0),3000).model,1);
  assert.throws(()=>installDustSurveys(data.subarray(0,100)));
  const star={id:'anchor',role:'observed-bright-star',positionParsec:eye,absoluteVisualMagnitude:0,effectiveTemperatureKelvin:5500};
  const side={...eye,z:700};
  const prepare=()=>prepareGalaxyPointSources([star],side,20)[0];
  const fallback=prepare().extinctionMagnitude;
  const originalReference=av(sun,eye,18);
  assert.ok(Math.abs(fallback-(av(side,eye,8)-originalReference))<1e-8);
  installDustSurveys(data);
  const live=prepare().extinctionMagnitude;
  // Both legs change and their differences can cancel in the final magnitude.
  assert.ok(Math.abs(av(sun,eye,18)-originalReference)>.1);
  assert.ok(Math.abs(live-(av(side,eye,8)-av(sun,eye,18)))<1e-8);
  assert.equal(prepareGalaxyPointSources([star],sun,20)[0].extinctionMagnitude,0);
});

test('both maps replace the model in their covered cells and taper across boundaries', async () => {
  const cache = createGalacticFieldCache(await unpack(GALAXY_FIELD_CACHE.path));
  for (const p of [sun, {...sun,x:-8180}, {...sun,x:-5000}]) {
    const mapped = surveyedDensity(p,0);
    assert.ok(mapped>0);
    assert.equal(surveyedDensity(p,100),mapped);
    assert.equal(sampleGalacticDustDensity(p),mapped);
    assert.equal(sampleGalacticStellarAndDustField(p).dustRelativeDensity,mapped);
    assert.equal(cache.sample(p).dustRelativeDensity,mapped);
  }
  for (const p of [{...sun,x:-6100},eye]) {
    const fromModel = surveyedDensity(p,1)-surveyedDensity(p,0);
    assert.ok(fromModel>0 && fromModel<.01, 'nearly complete coverage still blends a small fraction of the model');
    const live = sampleGalacticDustDensity(p);
    assert.equal(sampleGalacticStellarAndDustField(p).dustRelativeDensity,live);
    assert.ok(Math.abs(cache.sample(p).dustRelativeDensity-live)<.02);
  }
  for (const p of [centre,{x:12000,y:0,z:0},{...eye,z:900}]) assert.equal(surveyedDensity(p,5),5);
  for (const p of [{...sun,z:-320},{...sun,z:64},{...eye,z:0},{...eye,z:160},{...eye,x:-192}]) {
    const other={...p,z:p.z-1e-6};
    assert.ok(Math.abs(surveyedDensity(p,2)-surveyedDensity(other,2))<.00001);
  }
});

test('inner-disc sightline preserves nearby starlight and has stronger infrared transmission', () => {
  const d=direction(-5.8,5.7);
  const rows=sightlineTransmission(eye,d);
  assert.deepEqual(rows.map(r=>r.distance),[200,1000,3000]);
  assert.deepEqual(rows.map(r=>Math.round(100*r.visible)),[70,38,23]);
  assert.deepEqual(rows.map(r=>Math.round(100*r.infrared)),[91,78,68]);
  for (const [l,b] of [[-5.8,5.7],[0,0],[0,89],[90,0],[180,-70]]) {
    for (const origin of [sun,eye,centre]) {
      let prior=1;
      for (const row of sightlineTransmission(origin,direction(l,b))) {
        assert.ok(row.visible<=prior && row.infrared>=row.visible && row.infrared<=1);
        prior=row.visible;
      }
    }
  }
  assert.ok(av(sun,centre)>25 && av(sun,centre)<35);
  assert.ok(Math.abs(av(sun,centre)-av(sun,centre,1024))<.05);
  assert.ok(Math.abs(av(eye,centre)-av(eye,centre,1024))<.05);
});

test('the Data panel reports maps used along the ray, rather than just at its origin', () => {
  const d=direction(-5.8,5.7);
  assert.equal(dustCoverage(sun,d,200).local,1);
  const near=dustCoverage(sun,d,3000);
  assert.ok(near.local>.3 && near.inner>.5 && near.model<.1);
  const inner=dustCoverage(eye,d,3000);
  assert.equal(inner.local,0);
  assert.ok(inner.model>.3 && inner.inner>.4);
  assert.ok(dustCoverage(eye,direction(0,89),3000).model>.8);
  assert.equal(dustCoverage({x:-16000,y:0,z:0},d,3000).model,1);
});

test('the mapped central dust lane lies between visible starlight and a dark polar sky', () => {
  const sky=renderGalaxyAllSkyRadiancePixels(sun,'camera',72,36);
  const green=b=>sky[4*(36+72*Math.floor((90-b)/5))+1];
  assert.ok(green(-6)>35 && green(-6)>2*green(0));
  assert.ok(green(87)<8 && green(0)>green(87));
});

test('spiral structure redistributes thin-disc light without increasing the annular budget', () => {
  for(const radius of [2800,4000,8277,14000,16600]) {
    const values=Array.from({length:360},(_,i)=>spiralArmField(radius,i*Math.PI/180));
    const avg = a => a.reduce((s,v)=>s+v,0)/a.length;
    const newLight = values.map(v=>thinDiscLight(radius,v));
    assert.ok(Math.abs(avg(newLight)-(.76+.42*avg(values)))<1e-8);
    if (radius===8277) assert.ok(Math.max(...newLight)/Math.min(...newLight)>2);
  }
});

test('moving between radii does not change exposure for identical incident light', () => {
  // Two meridians at ±90 degrees. Both observers see the same uniform slab
  // and reach its top or bottom before the edge of the Galactic volume.
  const slab=()=>({thinDiscEmissivity:0,thickDiscEmissivity:0,barBulgeEmissivity:0,
    nuclearEmissivity:.4,dustRelativeDensity:0});
  for (const mode of ['camera','near-infrared']) {
    const render=p=>renderGalaxyAllSkyRadiancePixels(p,mode,2,4,'immersive',undefined,slab);
    const reference=render(sun);
    assert.ok(reference[1]>5 && reference[1]<180);
    assert.deepEqual(render(eye),reference);
  }
});

test('the all-sky integrator resolves thin foreground layers with the same physical column in either band', () => {
  for (const origin of [sun,eye]) for (const [l,b] of [[-5.8,5.7],[0,5],[-7,-3],[0,2],[8,4],[0,89]]) {
    const d=direction(l,b);
    const end={x:origin.x+32000*d.x,y:32000*d.y,z:32000*d.z};
    const reference=av(origin,end,1024);
    const visible=integrateGalaxyRadiance(origin,d,'camera');
    const ir=integrateGalaxyRadiance(origin,d,'near-infrared');
    assert.ok(Math.abs(visible.visualExtinctionMagnitude-reference)<.13);
    assert.ok(Math.abs(visible.visualExtinctionMagnitude-ir.visualExtinctionMagnitude)<1e-8);
    assert.ok(ir.green>visible.green);
  }
});

test('the nuclear map is local to individual cloud apertures and differentiates adjacent sightlines',()=>{
  installDustSurveys(data);
  // Component 1 and the denser Sgr B2 direction, projected from the
  // catalogue. Check against empty space off the plane at the same depth.
  for (const p of [{x:-44,y:-67,z:0},{x:-23,y:105,z:3}]) {
    const outside={...p,z:30};
    assert.ok(surveyedDensity(p,0)>100);
    assert.ok(surveyedDensity(outside,0)<.1);
    assert.equal(dustCoverage(p,direction(0,0),8).clouds,true);
    assert.equal(dustCoverage(outside,direction(0,0),8).clouds,false);
  }
  assert.equal(surveyedDensity(centre,0),0);
  const site={x:-454.8,y:0,z:0};
  const magnitude=av(site,centre,256);
  assert.ok(magnitude>6 && magnitude<7);
  assert.ok(Math.abs(magnitude-av(site,centre,2048))<.015);
  assert.ok(av({x:-20,y:0,z:0},centre,256)<magnitude/4);
  assert.ok(av(sun,centre,4200)>magnitude*3);
});
