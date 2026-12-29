import {useMemo} from 'react';
import { ObjectHeading } from './sky-collection';
import { useObservationLanguage } from './observation-language';
import type {ObservationMode, PointSourceSample} from '@/lib/rendering/contracts';
import type {Vector3} from '@/lib/physics/vector';
import {prepareGalaxyPointSources} from '@/lib/rendering/galaxy-star-renderer';
import {starName,starAliases,polarisDescription} from '@/lib/rendering/star-identities';
import {stellarSurfaces} from '@/lib/rendering/stellar-surfaces';
import {pointSourcePositionAtTime} from '@/lib/physics/kinematics';
import {subtractVector,vectorLength} from '@/lib/physics/vector';
import {distanceLabel} from '@/lib/rendering/space-flight';

const number=(value:number,digits=2)=>Number.isFinite(value)?value.toLocaleString('zh-CN',{maximumFractionDigits:digits}):'暂无数据';
export function StarDetail({source,observer,timeYears,mode,onClose,onCentre,flight}:{source:PointSourceSample;observer:Vector3;timeYears:number;mode:ObservationMode;onClose:()=>void;onCentre:()=>void;flight?:React.ReactNode}){
  const { t, language } = useObservationLanguage();
  const current = useMemo(() => prepareGalaxyPointSources([source], observer, Infinity, timeYears, mode)[0], [source, observer, timeYears, mode]);
  const infrared=mode==='near-infrared';
  const data = source.observedData;
  if (!data) return null;
  const distance = current?.distanceParsec ?? vectorLength(subtractVector(pointSourcePositionAtTime(source,timeYears),observer));
  const en = language === 'en';
  const surface=stellarSurfaces.find(record=>record.id===source.id);
  const yale=data.catalog==='yale-hipparcos';
  const nearby=data.catalog==='nearby-simbad';
  const title = source.displayName ? starName(source.displayName,language,source.id)
    : data.catalogueIdentifier ? t(`依巴谷 ${data.catalogueIdentifier}`)
    : data.henryDraperIdentifier ? `HD ${data.henryDraperIdentifier}`
    : `${language === 'en' ? 'Gaia sample' : '盖亚样本'} ${source.id.replace('gaia-dr3-bright-', '')}`;
  const aliases=starAliases(source.id,source.displayName).filter(name=>name!==title && name!==source.displayName);
  return <aside className="star-detail" aria-label={t("选中恒星的数据")}>
    <ObjectHeading key={source.id} id={source.id} onClose={onClose} closeLabel={t("关闭恒星详情")}>
      <span>{t("实测恒星")}</span><h2>{title}</h2>{source.displayName&&title!==source.displayName&&<small>{source.displayName}</small>}
    </ObjectHeading>
    <p className="star-detail-source">{nearby?(language==='en'?'SIMBAD · Nearby stellar supplement':'SIMBAD · 近邻恒星补充星表'):yale?t('耶鲁亮星表 · 依巴谷距离'):t('盖亚第三批公开数据 · 明亮恒星样本')}</p>
    <dl className="current-photometry">
      <div>
        <dt>{en ? 'Distance from you' : '距观察者'}</dt>
        <dd>{distance<.01?distanceLabel(distance):number(distance)+' pc'}<small>{en ? '≈ ' : '约 '}
          {distance<.01 ? number(distance*3.26156*365.25*86400,1)+(en?' light-seconds':' 光秒') : number(distance*3.26156)+(en?' ly':' 光年')}</small></dd>
      </div>
      <div>
        <dt>{infrared ? (en ? 'IR equivalent' : '近红外等效星等') : (en ? 'Apparent magnitude' : '模拟视星等')}</dt>
        <dd>{current ? number(current.apparentVisualMagnitude).replace('-', '−') + ' mag' : '—'}
          <small>{infrared ? (en ? 'Optical proxy' : '按光学亮度估算') : (en ? 'Outside atmosphere' : '未计入当地大气')}</small>
        </dd>
      </div>
    </dl>
    {source.id==='hip-11767'&&<p className="star-detail-summary">{polarisDescription[language]}</p>}
    {source.id==='hip-70890'&&<p className="star-detail-summary">{language==='en'?'Proxima Centauri is a red dwarf about 4.25 light-years from the Sun, and its closest stellar neighbour. At magnitude 11.13 it is too faint for unaided eyes from the solar neighbourhood. You can still locate it here, or use camera mode to see its light.':'比邻星是一颗红矮星，距太阳约 4.25 光年，是离太阳最近的恒星。在太阳邻域，它的视星等为 11.13，肉眼无法看见；你仍可定位它，或切换到感光模式观看星光。'}</p>}
    {!!aliases.length&&<p className="star-detail-aliases"><span>{language==='en'?'Also known as: ':'其他名称：'}</span>{aliases.join(' · ')}</p>}
    <dl>
      {data.catalogueIdentifier&&<div><dt>{t("依巴谷星表编号")}</dt><dd>{data.catalogueIdentifier}</dd></div>}
      {data.henryDraperIdentifier&&<div><dt>{t("亨利·德雷珀星表编号")}</dt><dd>{data.henryDraperIdentifier}</dd></div>}
      {data.catalog==='gaia-dr3'&&<div><dt>{t("本地样本序号")}</dt><dd>{source.id.replace('gaia-dr3-bright-','')}</dd></div>}
      <div><dt>{t("目录距离")}</dt><dd>{t(number(data.referenceDistanceParsec))}{t(" 秒差距")}</dd></div>
      <div><dt>{t("目录亮度")}</dt><dd>{t(number(data.referenceApparentMagnitude))}{t(" 星等")}</dd></div>
      {data.spectralType&&<div><dt>{t("光谱类型（源表原文）")}</dt><dd>{data.spectralType}</dd></div>}
      {data.rightAscensionDegrees!==undefined&&<div><dt>{language==='en'?'Right ascension (J2000)':'赤经（J2000）'}</dt><dd>{number(data.rightAscensionDegrees,4)}°</dd></div>}
      {data.declinationDegrees!==undefined&&<div><dt>{language==='en'?'Declination (J2000)':'赤纬（J2000）'}</dt><dd>{number(data.declinationDegrees,4)}°</dd></div>}
      <div><dt>{t("表面温度估计")}</dt><dd>{t(number(source.effectiveTemperatureKelvin,0))}{t(" 开尔文")}</dd></div>
      {surface&&<div><dt>{en?'Adopted radius':'采用半径'}</dt><dd>{surface.radius} ± {surface.error} R☉</dd></div>}
    </dl>
    <button type="button" className="star-centre" onClick={onCentre}>{t("将这颗星移到视野中央")}</button>
    {flight}
    {surface&&<p className="object-source">{en
      ?'The surface is illustrative. The model uses a fixed radius at the catalogue position.'
      :'星面纹理为示意。模型采用星表位置和固定半径，不模拟伴星轨道或脉动。'}{' '}
      <a href={surface.source} target="_blank" rel="noreferrer">{surface.reference} ↗</a></p>}
    <details><summary>{t("数据含义与来源")}</summary>
      <p>{en
        ? 'Catalogue values refer to the solar neighbourhood. The two readings above follow your position and the simulation clock. One parsec (pc) is about 3.26 light-years.'
        : '目录值以太阳邻域为参考。上方两项读数随观察位置和模拟时间变化。1 秒差距（pc）约为 3.26 光年。'}</p>
      <p>{en
        ? 'Lower magnitudes mean brighter stars. The estimate includes distance and interstellar dust. Local air, lensing and camera settings affect the view separately.'
        : '星等越小，恒星越亮。模拟视星等计入了距离和星际尘埃的影响。当地大气、引力透镜和相机设置会另外影响画面。'}</p>
      {infrared && <p>{en
        ? 'The estimate keeps the optical luminosity and applies the lower dust extinction of the simulated infrared channel. It is not a measured infrared magnitude.'
        : '这里沿用光学波段的光度，只降低尘埃消光。数值用于比较遮挡差异，不能当作近红外实测星等。'}</p>}
      <p>{en ? 'Catalogue band · ' : '目录波段 · '}{yale||nearby?t('可见光'):t('盖亚宽光学波段')}</p>
      {data.spectralType&&<p>{t("光谱类型按恒星光谱特征分类；上方保留源表的字母和数字写法，是类别，不是优劣评分。")}</p>}
      <p>{t("温度单位为开尔文，越大表示越热；")}{data.temperatureMethod==='colour-estimate'?t('此值由恒星颜色估算，不是直接温度测量。'):t('源于目录温度或颜色估计，当前精简文件未保留二者的逐星区分。')}</p>
      <p>{nearby?(language==='en'?'Motion is extrapolated from measured proper motion, radial velocity and parallax. The optical colour temperature is an approximate rendering estimate, especially for red and white dwarfs.':'运动由实测自行、径向速度与视差外推。颜色温度仅用于近似呈现星光，对红矮星和白矮星尤其不能当作精确测温。'):data.measuredVelocity?t('运动依据实测位置与速度外推。精简文件未保存官方恒星编号，本地样本序号不能作为官方编号查询。'):t('这颗星的位置和目录亮度有观测依据，动画中的速度来自族群模型，不能当作该星的实测运动。')}</p>
      <a href={nearby?'/data/nearby-stars-source.json':yale?'/data/bright-star-catalog-source.json':'/data/gaia-dr3-bright-6d-source.json'} target="_blank" rel="noreferrer">{t("查看数据来源与筛选说明")}</a>
      {!!aliases.length&&<p><a href={data.sourceUrl??'/data/chinese-star-names-source.json'} target="_blank" rel="noreferrer">{language==='en'?'Stellar name sources':'星名与别名来源'}</a></p>}
      {source.id==='hip-11767'&&polarisDescription.sources.map(link=><p key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label}</a></p>)}
    </details>
  </aside>;
}
