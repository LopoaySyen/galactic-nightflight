import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {serveGaiaCatalogue} from '../worker/gaia-catalogue.ts';
import {INFRARED_EXTINCTION_RATIO, integrateVisualExtinctionMagnitude} from '../lib/rendering/galaxy-radiance.ts';
import {StellarEngine} from '../lib/rendering/stellar-engine.ts';
import {STAR_STRIDE, SOLAR_ORIGIN, unpackStellarField} from '../lib/rendering/stellar-buffer.ts';
import {pickObservedStar} from '../lib/rendering/observed-star-interaction.ts';
import {prepareGalaxyPointSources,projectPreparedGalaxyPointSources} from '../lib/rendering/galaxy-star-renderer.ts';
import {openGaiaBrightStarCatalog,parseGaiaBrightStarCatalog} from '../lib/rendering/gaia-bright-star-catalog.ts';
import {includeNearbyStars,replacedGaiaRows} from '../lib/rendering/nearby-star-catalog.ts';
import {buildSkySearchIndex,searchSkyObjects,savedSkyObjects} from '../lib/rendering/sky-search.ts';

test('Gaia endpoint shares one catalogue read, projects compact magnitudes, and preserves measured records', async () => {
  const source=await readFile(new URL('../public/data/gaia-dr3-bright-6d.bin',import.meta.url));
  const rows=parseGaiaBrightStarCatalog(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength));
  let reads=0;
  const assets={fetch:async req=>{
    assert.equal(new URL(req.url).pathname,'/data/gaia-dr3-bright-6d.bin');
    reads++;
    return reads===1 ? new Response(null,{status:503}) : new Response(source);
  }};
  const request=(path,method='GET')=>serveGaiaCatalogue(new Request('https://local.test/api/gaia/v1/'+path,{method}),assets);
  assert.equal((await request('1','POST')).status,405);
  assert.equal((await request('0')).status,404);
  assert.equal((await request('magnitudes.bin')).status,503);
  const [response,first,last]=await Promise.all([request('magnitudes.bin'),request('1'),request(String(rows.length))]);
  assert.equal(reads,2);
  assert.deepEqual(await first.json(),rows[0]);
  assert.deepEqual(await last.json(),rows.at(-1));
  assert.equal((await request('1','HEAD')).body,null);
  assert.equal((await request(String(rows.length+1))).status,404);
  const magnitudes=new Float32Array(await response.arrayBuffer());
  assert.equal(magnitudes.length,rows.length);
  assert.ok(magnitudes.byteLength<source.byteLength/8);
  for (const row of replacedGaiaRows) magnitudes[row-1]=NaN;
  const dense=buildSkySearchIndex(includeNearbyStars(rows)), small=buildSkySearchIndex(includeNearbyStars([]));
  for (const term of ['','Gaia sample 1','盖亚样本 12','盖亚 157','Gaia 11621','Gaia DR3 11621','GAIA','sample1234','123','1234','Sirius','M42','盖亚样本 '+replacedGaiaRows[0]]) {
    const ids=results=>results.map(entry=>entry.id);
    assert.deepEqual(ids(searchSkyObjects(small,term,12,magnitudes)),ids(searchSkyObjects(dense,term)),term);
  }
  const saved=new Set(['gaia-dr3-bright-125','sun','gaia-dr3-bright-'+replacedGaiaRows[0]]);
  assert.deepEqual(savedSkyObjects(small,saved,magnitudes).map(r=>r.id),['sun','gaia-dr3-bright-125']);
});

test('switching from anchors to Gaia retains sample identity, photometry and motion without duplicates', async () => {
  const source=await readFile(new URL('../public/data/gaia-dr3-bright-6d.bin',import.meta.url));
  const table=openGaiaBrightStarCatalog(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength));
  const engine=new StellarEngine();
  engine.setCatalogue([],false);
  const query={id:1,position:SOLAR_ORIGIN,timeYears:0,mode:'camera',grade:'observational',width:384,catalogueVersion:1};
  assert.equal((await engine.prepare(query)).vertices.length,0);
  engine.setGaia(table.buffer,replacedGaiaRows);
  const field=await engine.prepare({...query,id:2,catalogueVersion:2});
  const {vertices,gaiaRows}=field;
  assert.equal(gaiaRows.length,table.sourceCount-replacedGaiaRows.length);
  assert.equal(gaiaRows.length,new Set(gaiaRows).size);
  assert.equal(vertices.length,gaiaRows.length*STAR_STRIDE);
  assert.ok(replacedGaiaRows.every(row=>!gaiaRows.includes(row)));

  const number=157;
  const star=table.row(number);
  const index=gaiaRows.indexOf(number);
  const [canvasStar]=unpackStellarField(vertices,SOLAR_ORIGIN,0,gaiaRows,offset=>offset===index*STAR_STRIDE);
  assert.equal(canvasStar.id,star.id);
  assert.equal(canvasStar.role,'observed-bright-star');
  assert.ok(Math.abs(canvasStar.apparentVisualMagnitude-star.observedData.referenceApparentMagnitude)<1e-5);
  const [anchor]=prepareGalaxyPointSources([star],SOLAR_ORIGIN);
  const d=anchor.skyDirection;
  const camera={azimuthDegrees:Math.atan2(d.y,d.x)*180/Math.PI+0.2,
    elevationDegrees:Math.asin(d.z)*180/Math.PI,horizontalFieldOfViewDegrees:3,upDirection:{x:.2,y:-.45,z:.87}};
  const observer={...SOLAR_ORIGIN,y:.15},time=300;
  const [live]=projectPreparedGalaxyPointSources([anchor],camera,1000,700,observer,time);
  const hit=(mode,air='space',zenith={x:0,y:0,z:1})=>pickObservedStar([],camera,observer,time,
    1000,700,live.canvasX,live.canvasY,.5,zenith,air,mode,-25,null,field);
  assert.equal(hit('camera')?.id,star.id);
  assert.equal(hit('naked-eye'),null,'below the naked-eye limit');
  assert.equal(hit('camera','clear',{x:-d.x,y:-d.y,z:-d.z}),null,'below the horizon');

  engine.setCatalogue([],true);
  const mixed=await engine.prepare({...query,id:3,catalogueVersion:3});
  assert.ok(mixed.vertices.length>vertices.length);
  assert.deepEqual(mixed.gaiaRows,gaiaRows);
  assert.ok(vertices.every((value,i)=>value===mixed.vertices[i]), 'Gaia rows occupy the same prefix, exactly once');
  const [lastReal,firstModel]=unpackStellarField(mixed.vertices,SOLAR_ORIGIN,0,mixed.gaiaRows,
    j=>j===vertices.length-STAR_STRIDE || j===vertices.length);
  assert.equal(lastReal.id,'gaia-dr3-bright-'+gaiaRows.at(-1));
  assert.equal(firstModel.role,'model-population-tracer');
  assert.equal(pickObservedStar([],camera,observer,time,1000,700,live.canvasX,live.canvasY,
    .5,camera.upDirection,'space','camera',-25,null,mixed,.25)?.id,star.id);
});

test('switching bands in place reprojects the same Gaia sample with the selected extinction', async () => {
  const data=await readFile(new URL('../public/data/gaia-dr3-bright-6d.bin',import.meta.url));
  const table=openGaiaBrightStarCatalog(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const engine=new StellarEngine();
  engine.setCatalogue([],false);
  engine.setGaia(table.buffer,replacedGaiaRows);
  const query={position:SOLAR_ORIGIN,timeYears:0,grade:'observational',width:384,catalogueVersion:1};
  const row=11621;
  const source=table.row(row);
  const column=integrateVisualExtinctionMagnitude(SOLAR_ORIGIN,source.positionParsec);
  assert.ok(column > 2, 'use a sightline with significant reddening');
  const optical=source.observedData.referenceApparentMagnitude;
  for (const [i,mode] of ['camera','near-infrared','camera'].entries()) {
    const field=await engine.prepare({...query,id:i+1,mode});
    const ir=mode==='near-infrared';
    assert.equal(field.infrared,ir);
    const record=field.gaiaRows.indexOf(row);
    assert.ok(record>=0);
    const [packed]=unpackStellarField(field.vertices,SOLAR_ORIGIN,0,field.gaiaRows,j=>j===record*STAR_STRIDE);
    const [detail]=prepareGalaxyPointSources([source],SOLAR_ORIGIN,Infinity,0,mode);
    const expected=optical-(ir ? (1-INFRARED_EXTINCTION_RATIO)*column : 0);
    assert.ok(Math.abs(packed.apparentVisualMagnitude-expected)<1e-4);
    assert.ok(Math.abs(packed.apparentVisualMagnitude-detail.apparentVisualMagnitude)<1e-4);
  }
});
