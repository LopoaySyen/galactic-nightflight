'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { tourStops } from '@/lib/rendering/sky-tour';
import { useObservationLanguage } from './observation-language';
import { FlightIcon } from './flight-icon';

type TourProps = {
  index: number;
  paused: boolean;
  ready: boolean;
  failed: boolean;
  onPause: (value: boolean) => void;
  onSelect: (index: number) => void;
  onExit: (stay: boolean) => void;
};

export function SkyTour({ index, paused, ready, failed, onPause, onSelect, onExit }: TourProps) {
  const { language } = useObservationLanguage();
  const en = language === 'en';
  const station = tourStops[index];
  const [hidden, setHidden] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const directory = useRef<HTMLDialogElement>(null);
  const choose = en ? 'Choose a stop' : '选择巡游站点';
  const advance = (step: number) => onSelect((index + step + tourStops.length) % tourStops.length);
  const keyboard = useEffectEvent((event: KeyboardEvent) => {
    if (browsing || event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.isComposing) return;
    if (event.key !== 'Escape' && (event.target as HTMLElement).closest('input,select,textarea,.observation-music')) return;
    if (event.key === 'ArrowLeft') advance(-1);
    else if (event.key === 'ArrowRight') advance(1);
    else if (event.key === ' ' && !(event.target as HTMLElement).closest('button,a')) onPause(!paused);
    else if (event.key === 'Escape') onExit(false);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => keyboard(event);
    const visibility = () => setHidden(document.hidden);
    visibility();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  return <section className="sky-tour" aria-label={en ? 'Deep sky tour' : '深空巡游'}>
    {ready && <span aria-hidden="true" key={station.id} className="tour-reveal"/>}
    <button className="tour-back" onClick={() => onExit(false)} type="button"><FlightIcon name="left" size={15}/>{en ? 'Exit tour' : '退出巡游'}</button>
    <div className="tour-caption" aria-live="polite">
      <button type="button" className="tour-label" aria-label={choose} aria-haspopup="dialog"
        onClick={() => { setBrowsing(true); directory.current?.showModal(); }}>
        <FlightIcon name="grid" size={15}/>{en ? 'All stops' : '全部站点'}
        <span>{String(index+1).padStart(2,'0')} / {String(tourStops.length).padStart(2,'0')}</span>
        <FlightIcon name="down" size={14}/>
      </button>
      <h2>{station.name[language]}</h2>
      <p>{failed ? <span className="photo-state">{en?'Photograph unavailable':'观测照片加载失败'}<button type="button" onClick={()=>onSelect(index)}>{en?'Retry':'重试'}</button></span> : ready ? station.note[language] : (en ? 'Loading photograph…' : '正在载入观测影像…')}</p>
      <a href={station.image.sourcePage} target="_blank" rel="noreferrer">{en ? 'Earth-view photo' : '地球视角影像'} · {station.image.creditShort} ↗</a>
    </div>
    <div className="tour-console">
      <div className="tour-route">{tourStops.map((stop,i) =>
        <button type="button" key={stop.id} aria-label={stop.name[language]} title={stop.name[language]}
          aria-current={i === index ? 'step' : undefined} onClick={() => onSelect(i)}>
          <span>{i === index && <i style={{ animationPlayState: paused || hidden || browsing || !ready ? 'paused' : 'running' }}
            onAnimationEnd={() => advance(1)}/>}</span>
        </button>)}</div>
      <div className="tour-transport">
        <button type="button" aria-label={en ? 'Previous stop' : '上一站'} onClick={() => advance(-1)}><FlightIcon name="left"/></button>
        <button type="button" className="tour-play" aria-label={paused ? (en ? 'Resume tour' : '继续巡游') : (en ? 'Pause tour' : '暂停巡游')} onClick={() => onPause(!paused)}><FlightIcon name={paused ? 'play' : 'pause'}/></button>
        <button type="button" aria-label={en ? 'Next stop' : '下一站'} onClick={() => advance(1)}><FlightIcon name="right"/></button>
        <button type="button" className="tour-stay" onClick={() => onExit(true)}>{en ? 'Explore here' : '在此观星'} <FlightIcon name="arrow" size={16}/></button>
      </div>
    </div>
    <dialog ref={directory} className="tour-directory" aria-label={choose}
      onClose={() => setBrowsing(false)} onKeyDown={event => event.stopPropagation()}>
      <header>
        <h2>{choose}</h2>
        <button type="button" onClick={() => directory.current?.close()} aria-label={en ? 'Close directory' : '关闭站点目录'}><FlightIcon name="close"/></button>
      </header>
      {browsing && <div className="tour-tiles">{tourStops.map((stop, i) =>
        <div key={stop.id}>
          <button type="button" aria-current={i === index ? 'step' : undefined} onClick={() => { onSelect(i); directory.current?.close(); }}>
            <span style={{ backgroundImage: `url("${stop.image.imagePath}")` }} aria-hidden="true"/>
            <strong>{stop.name[language]}</strong>
          </button>
          <a href={stop.image.sourcePage} target="_blank" rel="noreferrer">{stop.image.creditShort} ↗</a>
        </div>
      )}</div>}
    </dialog>
  </section>;
}
