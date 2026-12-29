import { GALAXY_FIELD_CACHE } from '../lib/rendering/galaxy-field-cache.ts';
import {unpackStellarField,STAR_STRIDE} from '../lib/rendering/stellar-buffer.ts';
const models = ({vertices,position,timeYears}) => unpackStellarField(vertices,position,timeYears);
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

test('background sky computation returns transferable pixels and prepared catalogues', async () => {
  const moduleUrl = new URL('../lib/rendering/sky-compute.worker.ts', import.meta.url).href;
  const worker = new Worker(`
    const { parentPort } = require('node:worker_threads');
    globalThis.self = { postMessage(data, options) { parentPort.postMessage(data, options?.transfer); } };
    import(${JSON.stringify(moduleUrl)}).then(() => parentPort.on('message', data => self.onmessage({data})));
  `, {eval:true});
  try {
    const response = new Promise((resolve,reject) => { let points; worker.on('message', message => { if(message.kind==='points') points=message; else resolve({...message,sources:points?.sources,galaxies:points?.galaxies}); }); worker.once('error',reject); });
    worker.postMessage({includeModel:true,catalogue:[{id:'worker-observed-test',positionParsec:{x:-8267,y:0,z:0},absoluteVisualMagnitude:1,effectiveTemperatureKelvin:5800,role:'observed-bright-star'}]});
    worker.postMessage({id:42,position:{x:-8277,y:0,z:0},timeYears:0,mode:'camera',grade:'observational',width:64,catalogueVersion:1});
    const result = await response;
    assert.equal(result.id,42);
    assert.equal(result.pixels.length,64*32*4);
    assert.equal(result.sources.length,1);
    assert.equal(result.sources[0].distanceParsec,10);
    assert.ok(result.galaxies.length > 2000);
    assert.ok(result.pixels.some((value,index)=>index%4!==3 && value>20));
  } finally { await worker.terminate(); }
});

test('travel near the reported central position keeps stars and retains the sharper sky during playback', async () => {
  const moduleUrl = new URL('../lib/rendering/sky-compute.worker.ts', import.meta.url).href;
  const worker = new Worker(`
    const { parentPort } = require('node:worker_threads');
    globalThis.self = { postMessage(data, options) { parentPort.postMessage(data, options?.transfer); } };
    import(${JSON.stringify(moduleUrl)}).then(() => {
      self.onmessage({data:{catalogue:[],includeModel:true}});
      parentPort.on('message', data => self.onmessage({data}));
    });
  `, {eval:true});
  const request = data => new Promise((resolve,reject) => {
    const messages=[];
    const receive=message=>{messages.push(message);if(message.kind!=='points'){
      worker.off('message',receive);worker.off('error',reject);resolve(messages);
    }};
    worker.on('message',receive);worker.once('error',reject);worker.postMessage(data);
  });
  try {
    const initial={id:1,position:{x:-166,y:1.5,z:0},timeYears:0,mode:'camera',grade:'observational',width:64,catalogueVersion:1};
    const first=await request(initial);
    assert.deepEqual(first.map(message=>message.kind),['points','radiance']);
    assert.ok(models(first[0]).filter(source=>source.apparentVisualMagnitude<12.4).length>1000);
    const playback=await request({...initial,id:2,timeYears:32,width:32});
    assert.deepEqual(playback.map(message=>message.kind),['ack']);
    assert.equal(playback[0].width,64,'playing must not replace a sharper cached sky with a blurred one');
    // A return during a jump can discard a completed message on the UI
    // thread. Request both cached layers again, retaining the sharper sky.
    const replayed=await request({...initial,id:20,width:32,replay:true});
    assert.deepEqual(replayed.map(message=>message.kind),['points','radiance']);
    assert.deepEqual(replayed[0].vertices,first[0].vertices);
    assert.equal(replayed[1].width,64);
    assert.deepEqual(replayed[1].pixels,first[1].pixels);
    const moved=await request({...initial,id:3,position:{x:-173,y:1.5,z:0},timeYears:2000,width:32});
    assert.deepEqual(moved.map(message=>message.kind),['points','radiance']);
    assert.equal(moved[0].position.x,-173);
    assert.ok(models(moved[0]).filter(source=>source.apparentVisualMagnitude<12.4).length>1000);
    assert.equal(models(moved[0])[0].preparationTimeYears,2000);
    assert.notEqual(models(moved[0])[0].distanceParsec,models(first[0])[0].distanceParsec);
    const selectedStar={id:'new-target',positionParsec:{x:-172,y:1.5,z:0},
      absoluteVisualMagnitude:1,effectiveTemperatureKelvin:5800,role:'observed-bright-star'};
    worker.postMessage({catalogue:[selectedStar],includeModel:true});
    const selected=await request({...initial,id:4,position:moved[0].position,timeYears:2000,width:32,catalogueVersion:2,layer:'points'});
    assert.deepEqual(selected.map(message=>message.kind),['points','ack']);
    assert.equal(selected[0].sources[0].id,'new-target');
    assert.equal(selected[0].sources.length,moved[0].sources.length+1);
    const baseline = moved[0].vertices;
    const matches = vertices => vertices.length === baseline.length && vertices.every((value,i) => value === baseline[i]);
    assert.ok(matches(selected[0].vertices), 'updating the selection should reuse the current stellar field');
    worker.postMessage({catalogue:[selectedStar],includeModel:false});
    const measured=await request({...initial,id:5,position:moved[0].position,timeYears:2000,width:32,catalogueVersion:3,layer:'points'});
    assert.equal(measured[0].vertices.length,0);
    assert.deepEqual(measured[0].sources,selected[0].sources);
    assert.ok(measured[0].galaxies.length>0);
    assert.ok(measured[0].galaxies.every(g=>g.evidence==='catalogued-local-group'));
    worker.postMessage({catalogue:[selectedStar],includeModel:true});
    const restored=await request({...initial,id:6,position:moved[0].position,timeYears:2000,width:32,catalogueVersion:4,layer:'points'});
    assert.deepEqual(restored.map(message=>message.kind),['points','points','ack']);
    const [local,full]=restored;
    assert.equal(local.partial,true);
    assert.ok(!full.partial);
    assert.ok(local.vertices.length>0 && local.vertices.length<full.vertices.length);
    assert.ok(local.vertices.every((value,i)=>value===full.vertices[i]), 'the foreground must persist as distant tracers arrive');
    assert.ok(matches(full.vertices), 'restoring the model must reproduce the entire field');
    assert.deepEqual(full.galaxies,selected[0].galaxies);
    const drag={...initial,id:7,layer:'points',position:moved[0].position,timeYears:2000,catalogueVersion:4,scrubbing:true,moving:true};
    const sample=await request(drag);
    assert.deepEqual(sample.map(message=>message.kind),['points','ack']);
    assert.equal(sample[0].partial,true);
    assert.equal(sample[0].vertices.length,local.vertices.length);
    assert.ok(sample[0].vertices.every((v,i)=>v===baseline[i]));
    const [flight]=await request({...drag,id:8,scrubbing:'flight'});
    assert.equal(flight.partial,true);
    assert.ok(flight.vertices.length>0 && flight.vertices.length<local.vertices.length);
    let j=0;
    for(let i=0;i<flight.vertices.length;i+=STAR_STRIDE){
      while(j<local.vertices.length&&local.vertices[j]!==flight.vertices[i])j+=STAR_STRIDE;
      assert.ok(j<local.vertices.length,'flying must reuse the same physical stars');
      for(let k=0;k<STAR_STRIDE;k++)assert.equal(local.vertices[j+k],flight.vertices[i+k]);
      j+=STAR_STRIDE;
    }
    const stop=await request({...drag,id:9,scrubbing:false,moving:false,width:384});
    assert.ok(matches(stop.at(-2).vertices),'releasing at the same coordinate always restores the entire field');
    assert.ok(!stop.at(-2).partial);
  } finally { await worker.terminate(); }
});

test('independent dust work returns a preview and can cancel obsolete fine detail', async () => {
  const moduleUrl = new URL('../lib/rendering/sky-compute.worker.ts', import.meta.url).href;
  const worker = new Worker(`
    const { parentPort } = require('node:worker_threads');
    globalThis.self = { postMessage(data, options) { parentPort.postMessage(data, options?.transfer); } };
    import(${JSON.stringify(moduleUrl)}).then(() => parentPort.on('message', data => self.onmessage({data})));
  `, {eval:true});
  try {
    const messages=[];
    const completed=new Promise((resolve,reject)=>{
      worker.on('message',message=>{
        messages.push(message);
        if(message.kind==='preview')worker.postMessage({cancel:true});
        if(message.kind==='ack'||message.kind==='radiance')resolve(message);
      });worker.once('error',reject);
    });
    worker.postMessage({id:77,position:{x:-8277,y:0,z:0},timeYears:0,mode:'camera',grade:'observational',width:384,catalogueVersion:0,layer:'radiance'});
    const result=await completed;
    assert.equal(messages[0].kind,'preview');assert.equal(messages[0].width,64);
    assert.equal(result.kind,'ack');assert.equal(result.width,0);
    assert.ok(!messages.some(message=>message.kind==='points'));
  }finally{await worker.terminate();}
});

test('cached volume refines without blurry previews and restores a previous stop without recomputation', {timeout:15000}, async () => {
  const moduleUrl=new URL('../lib/rendering/sky-compute.worker.ts',import.meta.url).href;
  const worker=new Worker(`
    const {parentPort}=require('node:worker_threads');
    globalThis.self={postMessage(data,options){parentPort.postMessage(data,options?.transfer);}};
    import(${JSON.stringify(moduleUrl)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));
  `,{eval:true});
  const request=(data,cancelImmediately=false)=>new Promise((resolve,reject)=>{
    const messages=[];
    const receive=message=>{
      messages.push(message);
      if(['radiance','ack','failed'].includes(message.kind)){
        worker.off('message',receive);worker.off('error',reject);resolve(messages);
      }
    };
    worker.on('message',receive);worker.once('error',reject);worker.postMessage(data);
    if(cancelImmediately)worker.postMessage({cancel:true});
  });
  try{
    const fieldData=new Uint8Array(gunzipSync(await readFile(new URL('../public'+GALAXY_FIELD_CACHE.path,import.meta.url))));
    worker.postMessage({fieldData},[fieldData.buffer]);
    const first={id:10,position:{x:-8277,y:0,z:0},timeYears:0,mode:'camera',grade:'observational',width:64,catalogueVersion:0,layer:'radiance'};
    const a=await request(first);
    assert.deepEqual(a.map(message=>message.kind),['radiance']);
    assert.equal(a[0].coarsePixels.length,a[0].pixels.length);
    assert.ok(a[0].pixels.some((value,index)=>value!==a[0].coarsePixels[index]),'refinement must restore dust structure');
    const night=await request({...first,id:15,mode:'dark-adapted'},true);
    assert.equal(night[0].kind,'radiance','switching visible responses should not launch another integral');
    const {renderGalaxyAllSkyRadiancePixels,sampleGalacticDustDensity}=await import('../lib/rendering/galaxy-radiance.ts');
    const {createGalacticFieldCache}=await import('../lib/rendering/galaxy-field-cache.ts');
    const cache=createGalacticFieldCache(new Uint8Array(gunzipSync(await readFile(new URL('../public'+GALAXY_FIELD_CACHE.path,import.meta.url)))));
    const fresh=renderGalaxyAllSkyRadiancePixels(first.position,'dark-adapted',64,32,first.grade,undefined,
      p=>({...cache.sampleStellar(p),dustRelativeDensity:sampleGalacticDustDensity(p)}));
    assert.deepEqual(night[0].pixels,fresh);
    assert.deepEqual(night[0].coarsePixels,renderGalaxyAllSkyRadiancePixels(first.position,'dark-adapted',64,32,first.grade,undefined,cache.sample));
    const b=await request({...first,id:11,position:{x:-3500,y:400,z:60}});
    assert.notDeepEqual(b[0].pixels,a[0].pixels,'relocating must change the sky');
    // A real cache hit finishes before a following cancel. A new striped
    // integral yields and must be cancelled; no fragile wall-clock threshold.
    const restored=await request({...first,id:12},true);
    assert.deepEqual(restored.map(message=>message.kind),['radiance']);
    assert.deepEqual(restored[0].pixels,a[0].pixels);
    assert.deepEqual(restored[0].coarsePixels,a[0].coarsePixels);
    const infrared=await request({...first,id:13,mode:'near-infrared'});
    assert.notDeepEqual(infrared[0].pixels,a[0].pixels,'spectral modes must not share a refined frame');
    const cancelled=await request({...first,id:14,position:{x:8277,y:0,z:0},width:384},true);
    assert.equal(cancelled.at(-1).kind,'ack');
    assert.equal(cancelled.at(-1).width,0);
  }finally{await worker.terminate();}
});
