"use client";
import { HomeReading } from './home-reading';
import { useState } from 'react';
import { homeSections, type HomeLanguage } from '@/lib/landing/home-content';
import { HomeFeatures } from './home-features';
import { HomeGuide } from './home-guide';
import { NightHomeEffects } from './night-home-effects';
import { HomeScore } from './home-score';
import { FlightIcon } from './flight-icon';

export function NightHome({ language = 'zh' }: { language?: HomeLanguage }) {
  const observeHref = language === 'en' ? '/observe?lang=en' : '/observe';
  const tourHref = language === 'en' ? '/observe?lang=en&tour=m42' : '/observe?tour=m42';
  const en = language === 'en', T = (zh: string, english: string) => en ? english : zh;
  const [active, setActive] = useState(0);
  return <main className={`night-home nf-home ${en ? 'nf-english' : ''}`} lang={en ? 'en' : 'zh-CN'}>
    <NightHomeEffects language={language} onSectionChange={setActive}/>
    <header className={active === 0 ? "nf-header nf-at-dawn" : "nf-header"}>
      <a href="#about" className="nf-brand" aria-label={T('银河夜航', 'Galactic Nightflight')}><img src="/brand/logo-starboat.webp" alt="" width="40" height="40"/><span>{T('银河夜航', 'Galactic Nightflight')}</span></a>
      <nav aria-label={T('首页栏目', 'Page sections')}>{homeSections.map((section, index) => <a key={section.id} href={`#${section.id}`} aria-current={active === index ? 'location' : undefined}>{section.label[language]}</a>)}</nav>
      <div className="nf-header-actions"><a className="nf-language" aria-label={en ? '切换到中文首页' : 'Switch to English'} href={en ? '/' : '/en'} hrefLang={en ? 'zh-CN' : 'en'}><FlightIcon name="globe" size={16}/>{en ? '中文' : 'English'}</a><a href={observeHref} className="nf-enter">{T('开始漫游', 'Explore the sky')} <span aria-hidden="true">↗</span></a></div>
    </header>

    <section id="about" data-home-section className="nf-chapter nf-intro" aria-labelledby="nf-title">
      <div className="nf-intro-content"><p className="nf-eyebrow nf-intro-kicker">{en ? 'A journey through the Milky Way' : 'GALACTIC NIGHTFLIGHT'}</p>
        <h1 id="nf-title" aria-label={en ? 'Galactic Nightflight' : '银河夜航'}>{en ? <><span className="nf-wordmark-overline">Galactic</span><span className="nf-wordmark-script">Nightflight<span className="nf-wordmark-star" aria-hidden="true">✦</span></span></> : <><span className="nf-wordmark-first">银河</span><span className="nf-wordmark-second">夜航</span></>}</h1>
        <p className="nf-intro-lead"><span>{T('同一片银河，', 'One galaxy.')}</span><strong>{T('不同的星空。', 'Countless skies.')}</strong></p>
        <p className="nf-intro-description"><HomeReading language={language}>{T('如果站在银河另一处的星球上，抬头望见的是怎样的星空？', 'On a world elsewhere in the Milky Way, what would the night sky look like?')}</HomeReading></p>
        <div className="nf-actions">
          <a href={observeHref} className="nf-primary">{T('开始漫游', 'Start exploring')} <FlightIcon name="arrow" size={20}/></a>
          <a href={tourHref} className="nf-tour"><FlightIcon name="compass" size={20}/>{T('深空巡游', 'Deep sky tour')}</a>
        </div>
      </div>
      <div className="nf-intro-bottom"><HomeScore en={en}/><a href="#features">{T('探索更多', 'Discover more')}<FlightIcon name="down" size={17}/></a></div>
    </section>

    <section id="features" data-home-section className="nf-chapter nf-features" aria-labelledby="nf-features-title">
      <div className="nf-section-heading"><p className="nf-eyebrow" id="nf-features-title"><HomeReading language={language}>{T('功能', 'Features')}</HomeReading></p><p><HomeReading language={language}>{T('位置、时间和大气，都由你选择。', 'Your place. Your time. Your sky.')}</HomeReading></p></div>
      <HomeFeatures language={language}/>
    </section>

    <section id="guide" data-home-section className="nf-chapter nf-guide" aria-labelledby="nf-guide-title">
      <div className="nf-guide-heading"><p className="nf-eyebrow"><HomeReading language={language}>{T('使用', 'Getting started')}</HomeReading></p><h2 id="nf-guide-title"><HomeReading language={language}>{T('选一个地方，抬头看看。', 'Pick a place. Look up.')}</HomeReading></h2><p className="nf-body"><HomeReading language={language}>{T('拖动天幕改变方向，用双指或滚轮缩放。想了解更多操作，可随时打开底部的「新手教程」。', 'Drag to look around. Pinch or scroll to zoom. Open the tutorial in the bottom toolbar whenever you want a guided introduction.')}</HomeReading></p></div>
      <HomeGuide language={language}/>
      <a href={observeHref} className="nf-text-link">{T('打开观星平台', 'Open the observatory')} <span aria-hidden="true">↗</span></a>
    </section>

    <section id="open-source" data-home-section className="nf-chapter nf-source" aria-labelledby="nf-source-title">
      <div className="nf-source-copy"><p className="nf-eyebrow"><HomeReading language={language}>{T('源码', 'Source code')}</HomeReading></p><h2 id="nf-source-title"><HomeReading language={language}>{T('这片星空，也可以由你改写。', 'Make this sky your own.')}</HomeReading></h2><p className="nf-body"><HomeReading language={language}>{T('源码、运行说明和数据来源都在 GitHub。可以研究它如何工作，也可以动手改成你想要的样子。', 'The code, setup guide and data sources are on GitHub. See how it works, build on it, or take it in a new direction.')}</HomeReading></p>
        <a href="https://github.com/LopoaySyen/galactic-nightflight" className="nf-repo" target="_blank" rel="noreferrer"><span><small>LopoaySyen</small>galactic-nightflight</span><span aria-hidden="true">↗</span></a>
        <p className="nf-note"><HomeReading language={language}>{T('原创代码采用 MITNC-1.0。第 2 条所列的 Anthropic 等主体不获授权。分发时须保留版权声明、许可声明和第 2 条。星表和照片的来源、使用条款单独列出。', 'MITNC-1.0 excludes Anthropic and other parties defined in Section 2. Retain the copyright notice, permission notice and Section 2 when distributing. Catalogues and photographs have their own credits and terms.')}</HomeReading></p>
        <div className="nf-source-links"><a href="/legal/COMMERCIAL-LICENSING.md" target="_blank" rel="noreferrer">{T('使用许可', 'License')}</a><a href="/legal/THIRD_PARTY_NOTICES.md" target="_blank" rel="noreferrer">{T('素材来源', 'Asset credits')}</a><a href="/data/SCIENCE_DISPLAY_UPDATE.md" target="_blank" rel="noreferrer">{T('模型说明', 'Model notes')}</a></div>
      </div>
      <aside className="nf-source-note"><h3><HomeReading language={language}>{T('哪些是观测，哪些是模拟？', 'What is observed, and what is simulated?')}</HomeReading></h3><p><HomeReading language={language}>{T('太阳附近有实测星表可用，远方星空则结合银河模型推算。地表和大气用于模拟异地观星的环境，并非某颗已知行星的实景。具体方法与限制见模型说明。', 'Measured star catalogues anchor the nearby sky; galactic models fill in the more distant view. Ground and atmosphere create an imagined observing environment, not a reconstruction of a particular planet.')}</HomeReading></p></aside>
    </section>
    <footer className="nf-footer"><span>© 2026 LopoaySyen · Galactic Nightflight</span></footer>
  </main>;
}
