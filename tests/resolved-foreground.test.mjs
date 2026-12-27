import assert from 'node:assert/strict';
import test from 'node:test';
import {ResolvedForeground} from '../lib/rendering/resolved-foreground.ts';
import {solarSurveyWeight, solarViewingPosition} from '../lib/rendering/solar-star.ts';
import {STAR_STRIDE, SOLAR_ORIGIN, unpackStellarField} from '../lib/rendering/stellar-buffer.ts';
import {diffuseFraction} from '../lib/rendering/stellar-luminosity.ts';
import {cataloguedExtragalacticSources,prepareExtragalacticSources} from '../lib/rendering/extragalactic-catalog.ts';
import {integrateGalaxyRadiance, INFRARED_EXTINCTION_RATIO, integrateVisualExtinctionMagnitude} from '../lib/rendering/galaxy-radiance.ts';
import {projectPreparedGalaxyPointSources,visitGalaxyPoints} from '../lib/rendering/galaxy-star-renderer.ts';
import {observedStarMagnitude} from '../lib/rendering/observed-star-interaction.ts';
import {localZenith} from '../lib/rendering/local-frame.ts';
import {PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND} from '../lib/physics/kinematics.ts';

const foreground = new ResolvedForeground();
function stars(position, time=0) {
  const {buffer,count}=foreground.append(new Float32Array(0),0,position,time);
  const data=buffer.subarray(0,count*STAR_STRIDE);
  assert.equal(data.length,count*STAR_STRIDE);
  assert.ok(data.every(Number.isFinite));
  return data;
}
const inner={x:-3244,y:0,z:0};

test('a bright foreground is resolved in the inner disc, not copied to the Sun or the halo',()=>{
  assert.equal(stars(SOLAR_ORIGIN).length,0);
  assert.equal(stars({...inner,z:18000}).length,0);
  assert.equal(solarSurveyWeight(SOLAR_ORIGIN,0),1);
  assert.equal(solarSurveyWeight(inner,0),0);
  assert.ok(Math.abs(solarSurveyWeight({...SOLAR_ORIGIN,y:550},0)-.5)<1e-8);
  for(const years of [-1000000,1000000]) {
    assert.equal(solarSurveyWeight(solarViewingPosition(years),years),1);
    assert.ok(solarSurveyWeight(SOLAR_ORIGIN,years)<1);
  }
  const zenith=localZenith(22);
  const camera={azimuthDegrees:-5.8,elevationDegrees:5.7,horizontalFieldOfViewDegrees:86,upDirection:zenith};
  const field=unpackStellarField(stars(inner),inner,0);
  const points=projectPreparedGalaxyPointSources(field,camera,2490,1892,inner,0);
  const bright=points.filter(point=>observedStarMagnitude(point,zenith,'earth-clear','camera',-18)<=6.2);
  assert.ok(bright.length>500 && bright.length<4000, 'previously just 43 points from all sources, with no local stars');
  assert.ok(bright.some(point=>point.distanceParsec<10));
  assert.ok(bright.every(point=>point.role==='model-population-tracer'));
});

// Use three independent velocity components to locate the same world star
// after both a cell crossing and a change in stellar epoch.
function nearby(data) {
  const entries=new Map();
  for(let i=0;i<data.length;i+=STAR_STRIDE) {
    if(Math.hypot(data[i],data[i+1],data[i+2])>=16)continue;
    const key=data.subarray(i+3,i+6).join(',');
    entries.set(key,data.subarray(i,i+STAR_STRIDE));
  }
  return entries;
}
test('neighbouring cells and the full time range preserve common stellar positions and colours',()=>{
  const origin={x:-3300,y:-.02,z:-.02};
  const next={x:-3299.96,y:.02,z:.02};
  for(const epoch of [-1000000,0,999990]){
    const before=nearby(stars(origin,epoch));
    const after=nearby(stars(next,epoch+10));
    let shared=0;
    for(const [key,a] of before){
      const b=after.get(key);
      if(!b) continue;
      shared++;
      for(let axis=0;axis<3;axis++){
        const delta=10*a[axis+3]*PARSEC_PER_YEAR_PER_KILOMETRE_PER_SECOND-.04;
        assert.ok(Math.abs(b[axis]-a[axis]-delta)<.00001);
        assert.ok(Math.abs(b[axis+7]-a[axis+7])<.002);
      }
      assert.equal(a[10],b[10]);
      assert.ok(Math.abs(a[6]-b[6])<.005);
    }
    assert.ok(shared>400 && shared>.985*before.size, 'a cell edge must not reshuffle the stars');
  }
});

test('the average point-source light leaves the diffuse component without erasing the dust or the nucleus',()=>{
  assert.ok(diffuseFraction(0)>.2 && diffuseFraction(0)<.4);
  for(let d=1;d<=225;d++)assert.ok(diffuseFraction(d)>=diffuseFraction(d-1));
  assert.equal(diffuseFraction(225),1);
  const ray={x:0,y:0,z:1};
  const total=integrateGalaxyRadiance(inner,ray,'camera');
  const diffuse=integrateGalaxyRadiance(inner,ray,'camera',undefined,'diffuse');
  assert.equal(total.visualExtinctionMagnitude,diffuse.visualExtinctionMagnitude);
  for(const c of ['red','green','blue'])assert.ok(diffuse[c]>0 && diffuse[c]<total[c]);
  const nucleus=()=>({thinDiscEmissivity:0,thickDiscEmissivity:0,barBulgeEmissivity:0,nuclearEmissivity:1,dustRelativeDensity:0});
  assert.deepEqual(integrateGalaxyRadiance(inner,ray,'camera',nucleus),
    integrateGalaxyRadiance(inner,ray,'camera',nucleus,'diffuse'));
});

test('infrared dust is applied before culling and uses the same transmission for distant objects',()=>{
  const target={x:-5200,y:0,z:0};
  const d=target.x-SOLAR_ORIGIN.x;
  const av=integrateVisualExtinctionMagnitude(SOLAR_ORIGIN,target);
  const absolute=13.4-.5*av-5*Math.log10(d/10);
  const star={id:'obscured',positionParsec:target,role:'model-population-tracer',absoluteVisualMagnitude:absolute,effectiveTemperatureKelvin:5200};
  const values=[];
  for (const mode of ['camera','near-infrared']) {
    visitGalaxyPoints([star],SOLAR_ORIGIN,0,13.4,13.4,(_s,_p,_d,_abs,ext)=>values.push(ext),mode);
  }
  assert.equal(values.length,1);
  assert.ok(Math.abs(values[0]-av*INFRARED_EXTINCTION_RATIO)<1e-7);
  const galaxy={...cataloguedExtragalacticSources[0],positionParsec:target};
  const [visible]=prepareExtragalacticSources([galaxy],SOLAR_ORIGIN);
  const [ir]=prepareExtragalacticSources([galaxy],SOLAR_ORIGIN,'near-infrared');
  assert.ok(Math.abs(visible.apparentVisualMagnitude-ir.apparentVisualMagnitude-av*(1-INFRARED_EXTINCTION_RATIO))<1e-7);
});
