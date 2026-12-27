"use client";

import { HomeReading } from './home-reading';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { HomeLanguage } from '@/lib/landing/home-content';

const steps = [
  {
    id: 'look', image: '/guide/observatory.jpg', animation: '/guide/look.webp',
    title: { zh: '转动视线', en: 'Look around' },
    hint: { zh: '拖动天幕 · 滚轮缩放', en: 'Drag to turn · Scroll to zoom' },
    body: { zh: '拖动星空转向，用滚轮或双指缩放。在「朝向」中可一键望向银心、银河外围或银盘两极。', en: 'Drag to look around. Pinch or scroll to zoom. Use View to look towards the centre, outer galaxy or either galactic pole.' },
    alt: { zh: '太阳邻域的模拟夜空，顶部显示方位角，底部可以控制时间', en: 'The solar neighbourhood with a bearing scale above and time controls below' },
    caption: { zh: '太阳邻域的天幕与观察工具', en: 'The solar-neighbourhood sky and observing tools' },
  },
  {
    id: 'move', image: '/guide/position-jump.jpg', animation: '/guide/move.webp',
    title: { zh: '移动观察位置', en: 'Move your position' },
    hint: { zh: '选择地点 · 换一片星空', en: 'Choose a place · Find another sky' },
    body: { zh: '在「位置」里选择内银河，也可以拖动银盘示意图。移动后，恒星的方向和亮度会随之改变。', en: 'Open “Position” to choose a preset or a point on the galactic map. Moving the observer recalculates stellar directions and brightness.' },
    alt: { zh: '银河盘导航已选中内银河，星图标记观察者的位置和朝向', en: 'Inner galaxy selected on the map with observer position and viewing direction' },
    caption: { zh: '已从太阳邻域跳转至内银河', en: 'After a jump from the solar neighbourhood to the inner galaxy' },
  },
  {
    id: 'inspect', image: '/guide/star-details.jpg', animation: '/guide/inspect.webp',
    title: { zh: '查看天体资料', en: 'Inspect an object' },
    hint: { zh: '搜索名称 · 点选查看', en: 'Search by name · Select to inspect' },
    body: { zh: '点击星点或搜索「天狼星」，查看它的星等、距离和资料来源。点亮星标，下次可以从收藏里找到它。', en: 'Search for Sirius or select a star. Check its magnitude, distance and source, then select the star icon to save it to Favourites.' },
    alt: { zh: '天狼星资料操作截图，右侧展示目录编号、距离、亮度与温度估计', en: 'Sirius selected with catalogue identifiers, distance, brightness and estimated temperature in the side panel' },
    caption: { zh: '选中天狼星，查看实测资料', en: 'Sirius selected, with measured catalogue information' },
  },
] as const;

function subscribeMotion(change: () => void) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', change);
  document.addEventListener('visibilitychange', change);
  return () => { media.removeEventListener('change', change); document.removeEventListener('visibilitychange', change); };
}
function motionSnapshot() {
  return document.hidden ? 'hidden' : window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'ready';
}

export function HomeGuide({ language }: { language: HomeLanguage }) {
  const [selected, setSelected] = useState(0);
  const [playback, setPlayback] = useState<'auto' | 'play' | 'still'>('auto');
  const [inView, setInView] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const motion = useSyncExternalStore(subscribeMotion, motionSnapshot, () => 'hidden');
  const animate = inView && playback !== 'still' && (motion === 'ready' || (motion === 'reduced' && playback === 'play'));
  useEffect(() => {
    const element = previewRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: .1 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const en = language === 'en';
  const asset = (path: string) => en ? path.replace('/guide/', '/guide/en/') : path;
  return <div className="nf-guide-demo">
    <div className="nf-guide-tabs" role="tablist" aria-label={en ? 'Choose an operation' : '选择操作'} aria-orientation="vertical">
      {steps.map((step, index) => <button key={step.id} id={`guide-${step.id}`} className="nf-guide-step" type="button" role="tab" aria-selected={selected === index} aria-controls={`guide-panel-${step.id}`} tabIndex={selected === index ? 0 : -1} onClick={() => setSelected(index)} onKeyDown={event => {
        let next = index;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % steps.length;
        else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index + steps.length - 1) % steps.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = steps.length - 1;
        else return;
        event.preventDefault(); setSelected(next); document.getElementById(`guide-${steps[next].id}`)?.focus();
      }}>
        <span className="nf-guide-step-title">{step.title[language]}<span aria-hidden="true">↗</span></span>
        <span className="nf-guide-step-hint">{step.hint[language]}</span>
        <span className="nf-guide-step-body"><HomeReading language={language}>{step.body[language]}</HomeReading></span>
      </button>)}
    </div>
    <div className="nf-guide-preview" ref={previewRef}>
      {steps.map((step, index) => <figure key={step.id} id={`guide-panel-${step.id}`} className={`nf-guide-shot ${index === selected ? 'is-active' : ''}`} role="tabpanel" aria-labelledby={`guide-${step.id}`} aria-hidden={index !== selected} inert={index !== selected}>
        <a className="nf-guide-image-link" href={asset(animate && index === selected ? step.animation : step.image)} target="_blank" rel="noreferrer" aria-label={`${step.title[language]} · ${en ? 'View full-size demonstration' : '查看完整操作演示'}`}>
          <span className="nf-guide-feather"><img src={asset(animate && index === selected ? step.animation : step.image)} width="1363" height="936" loading="lazy" decoding="async" alt={step.alt[language]}/></span>
          <span className="nf-guide-expand" aria-hidden="true">{en ? 'View full size' : '查看大图'} ↗</span>
        </a>
      </figure>)}
    </div>
    <div className="nf-guide-meta">
      <span className="nf-guide-shot-label">{en ? 'RECORDED IN THE OBSERVATORY' : '实际操作录制'}</span>
      <button type="button" className="nf-guide-playback" aria-pressed={animate} onClick={() => setPlayback(animate ? 'still' : 'play')}>{animate ? (en ? 'Show still image' : '显示静态图') : (en ? 'Play demonstration' : '播放演示')}</button>
      <span className="nf-guide-caption"><HomeReading language={language}>{steps[selected].caption[language]}</HomeReading></span>
      <p className="nf-guide-mobile-copy"><HomeReading language={language}>{steps[selected].body[language]}</HomeReading></p>
    </div>
  </div>;
}
