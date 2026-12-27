"use client";

import { memo, useId, type PointerEvent } from 'react';
import {
  galactocentricAzimuthDegrees, galactocentricLatitudeDegrees, galactocentricRadiusParsec,
  positionFromGalactocentricAngles, updateFromPlanarPoint, updateRadiusPreservingAzimuth,
} from '@/lib/physics/coordinates';
import type { Vector3 } from '@/lib/physics/vector';
import { BAR_ANGLE_RADIANS, spiralArmPhase } from '@/lib/rendering/galaxy-radiance';
import { observerPresets } from '@/lib/rendering/observer-presets';
import type { ViewCamera } from '@/lib/rendering/contracts';
import { useObservationLanguage } from './observation-language';
import { InstrumentRange } from './observation-instruments';

const minDistance = 100;
const maxDistance = 20_000;
const mapRadius = 96;
const unit = mapRadius / maxDistance;
const sun = observerPresets[0].position;

// Draw the same logarithmic arms as the emissivity model, viewed from +Z.
const armPath = Array.from({length: 169}, (_, i) => {
  const radius = 2400 * Math.pow(17_000/2400, i/168);
  const angle = spiralArmPhase(radius);
  const x = unit * radius * Math.cos(angle);
  const y = -unit * radius * Math.sin(angle);
  return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
}).join('');

const Disc = memo(function Disc() {
  const { language } = useObservationLanguage();
  const id = useId();
  return <>
    <defs>
      <radialGradient id={id+'core'}>
        <stop stopColor="#fce0b0" stopOpacity=".76"/>
        <stop offset=".32" stopColor="#d9b182" stopOpacity=".42"/>
        <stop offset="1" stopColor="#d9b182" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id={id+'disc'}>
        <stop stopColor="#ffd4a0" stopOpacity=".24"/>
        <stop offset=".38" stopColor="#928fa5" stopOpacity=".14"/>
        <stop offset="1" stopColor="#6a819f" stopOpacity=".02"/>
      </radialGradient>
      <path id={id+'arm'} d={armPath} fill="none"/>
    </defs>
    <circle r={mapRadius} fill={'url(#'+id+'disc)'} stroke="#b2c3de42" strokeWidth=".7"/>
    {[24,48,72].map(r => <circle key={r} r={r} fill="none" stroke="#b2c3de44" strokeWidth=".65" strokeDasharray="2 3"/>)}
    <path d="M-103 0H103M0 -103V103" stroke="#a6b7ca38" strokeWidth=".65"/>
    {[0,90,180,270].map(angle => <g key={angle} transform={'rotate('+angle+')'} stroke="#b8c9eb" strokeLinecap="round">
      <use href={'#'+id+'arm'} opacity=".055" strokeWidth="9"/>
      <use href={'#'+id+'arm'} opacity=".09" strokeWidth="4"/>
      <use href={'#'+id+'arm'} opacity=".32" strokeWidth="1"/>
    </g>)}
    <ellipse rx="29" ry="11" transform={'rotate('+(-BAR_ANGLE_RADIANS*180/Math.PI)+')'} fill={'url(#'+id+'core)'}/>
    <circle r="2.5" fill="#fff4e0"/>
    <circle cx={sun.x*unit} cy={-sun.y*unit} r="3.6" fill="none" stroke="#c4e0ff" strokeWidth="1.2"/>
    <g className="map-key">
      <text x="-139" y="-89">{language==='en' ? 'Disc model' : '银盘示意'}</text>
      <text x="139" y="-89" textAnchor="end">X · Y</text>
      <text x="-139" y="99">5 kpc</text>
      <path d="M-139 85v-4h24v4" fill="none" stroke="#b0bbcd"/>
      <text x="139" y="99" textAnchor="end">20 kpc</text>
    </g>
  </>;
});

interface NavigationProps {
  position: Vector3;
  onMove: (position: Vector3)=>void;
  onScrub: (moving: boolean)=>void;
}

export function GalaxyMinimap({position, camera, onMove, onScrub}: NavigationProps & {camera: ViewCamera}) {
  const {language, t} = useObservationLanguage();
  const en = language === 'en';
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    onMove(updateFromPlanarPoint(point.x/unit, -point.y/unit, minDistance, maxDistance, galactocentricAzimuthDegrees(position)).positionParsec);
  };
  const halfAngle = camera.horizontalFieldOfViewDegrees * Math.PI / 360;
  const depth = Math.cos(camera.elevationDegrees * Math.PI / 180) * 28;
  const x = Math.cos(halfAngle) * depth, y = Math.sin(halfAngle) * depth;
  return <div className="map-instrument">
    <svg className="galaxy-minimap" viewBox="-150 -110 300 220" role="img"
      aria-label={t("银河盘面位置图；点击或拖动观察者点可连续改变位置")}
      onPointerDown={event=>{
        if (!event.isPrimary || event.button!==0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        onScrub(true);
        move(event);
      }}
      onPointerMove={event=>{if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);}}
      onPointerUp={event=>{if (event.currentTarget.hasPointerCapture(event.pointerId)) onScrub(false);}}
      onLostPointerCapture={()=>onScrub(false)} onPointerCancel={()=>onScrub(false)}>
      <Disc/>
      <g transform={'translate('+position.x*unit+','+(-position.y*unit)+') rotate('+(-camera.azimuthDegrees)+')'}>
        {depth>2 && <>
          <path d={'M0 0L'+x+' '+(-y)+'A'+depth+' '+depth+' 0 0 1 '+x+' '+y+'Z'} fill="#f6d08927"/>
          <path d={'M0 0H'+depth} stroke="var(--gold)" strokeWidth="1.1"/>
        </>}
        <circle r="7" fill="#f5c77525" stroke="var(--gold)" strokeWidth=".8"/>
        <circle r="3.5" fill="var(--gold)" stroke="#49301c"/>
      </g>
    </svg>
    <div className="map-legend">
      <span>{en?'Observer':'观察者'}</span><span>{en?'Sun at epoch':'太阳锚点'}</span><span>{en?'Centre':'银心'}</span>
    </div>
  </div>;
}

export function PositionDials({position, onMove, onScrub}: NavigationProps) {
  const {language, locale} = useObservationLanguage();
  const en = language==='en';
  const radius = galactocentricRadiusParsec(position);
  const latitude = galactocentricLatitudeDegrees(position);
  const azimuth = galactocentricAzimuthDegrees(position);
  const scrub = {
    onPointerDown: (event: PointerEvent<HTMLInputElement>)=>{
      event.currentTarget.setPointerCapture(event.pointerId);
      onScrub(true);
    },
    onLostPointerCapture: ()=>onScrub(false),
    onBlur: ()=>onScrub(false),
  };
  const distance = radius && radius<.05 ? radius.toExponential(1) : radius.toLocaleString(locale,{maximumFractionDigits:1});
  return <section className="position-dials">
    <h3>{en?'Fine positioning':'精调位置'}</h3>
    <label className="planetarium-range radius-range">
      <span><b>{en?'Distance to centre':'距银心'}</b><output>{distance} pc</output></span>
      <InstrumentRange {...scrub} min="0" max="1" step="0.00001" aria-valuetext={distance+' pc'}
        value={Math.log(Math.max(radius,minDistance)/minDistance)/Math.log(maxDistance/minDistance)}
        onChange={event=>onMove(updateRadiusPreservingAzimuth(position, minDistance*(maxDistance/minDistance)**Number(event.target.value), azimuth))}/>
    </label>
    <label className="planetarium-range">
      <span><b>{en?'Azimuth around centre':'绕银心方位角'}</b><output>{azimuth.toFixed(1)}°</output></span>
      <InstrumentRange {...scrub} min="-180" max="179.9" step="0.1" value={azimuth}
        onChange={event=>onMove(positionFromGalactocentricAngles(radius, Number(event.target.value), latitude))}/>
    </label>
    <label className="planetarium-range">
      <span><b>{en?'Angle above disc':'相对银盘仰角'}</b><output>{latitude.toFixed(1)}°</output></span>
      <InstrumentRange {...scrub} min="-89.9" max="89.9" step="0.1" value={latitude}
        onChange={event=>onMove(positionFromGalactocentricAngles(radius, azimuth, Number(event.target.value)))}/>
    </label>
    <p>{en?'Both angles keep the distance to the centre fixed. Negative elevations move below the disc.':'调整角度时，到银心的距离保持不变。仰角为负时，观察者位于银盘下方。'}</p>
  </section>;
}
