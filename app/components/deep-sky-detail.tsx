import { CopyViewButton } from './observation-instruments';
import { ObjectHeading } from './sky-collection';
import { useObservationLanguage } from './observation-language';
import type {DeepSkyTarget} from '@/lib/rendering/sky-object-catalog';
import type {Vector3} from '@/lib/physics/vector';
const number=(value:number)=>value.toLocaleString('zh-CN',{maximumFractionDigits:2});
export function DeepSkyDetail({target,observer,onClose,onCentre,photoState,onRetry,link,flight}:{
  flight?:React.ReactNode;
  target:DeepSkyTarget;observer:Vector3;onClose:()=>void;onCentre:()=>void;
  photoState?:'loading'|'failed';onRetry:()=>void;link?:()=>string;
}){
  const { t,language } = useObservationLanguage();
  const referenceDistance=Math.hypot(target.positionParsec.x+8277,target.positionParsec.y,target.positionParsec.z);
  const distance=Math.hypot(target.positionParsec.x-observer.x,target.positionParsec.y-observer.y,target.positionParsec.z-observer.z);
  return <aside className="star-detail deep-sky-detail" aria-label={t("选中星云、星团或星系的资料")}>
    <ObjectHeading key={target.id} id={target.id} onClose={onClose} closeLabel={t("关闭天体详情")}
      action={<button type="button" className="star-centre" onClick={onCentre}>{language==='en'?'Centre & zoom':'居中放大'}</button>}>
      <span>{t(target.kind)}{t(" · 目录天体")}</span><h2>{language==='en'&&target.nameEn?target.nameEn:t(target.name)}</h2>
    </ObjectHeading>
    {flight}
    {photoState && <div className="photo-state" role="status">
      {photoState==='loading' ? (language==='en'?'Loading photograph…':'正在载入观测照片…') : <>
        {language==='en'?'Photograph unavailable':'观测照片加载失败'}
        <button type="button" onClick={onRetry}>{language==='en'?'Retry':'重试'}</button>
      </>}
    </div>}
    <p>{language==='en'&&target.descriptionEn?target.descriptionEn:t(target.description)}</p>
    {target.image?.redshift?<dl><div><dt>{language==='en'?'Source redshift':'背景源红移'}</dt><dd>{target.image.redshift}</dd></div><div><dt>{language==='en'?'Angular-diameter distance for projection':'用于投影的角直径距离'}</dt><dd>{number(referenceDistance/1e6)} Mpc</dd></div></dl>:<>
    <p className="object-unit-note">{language==='en'?'Reference distance is measured from the solar neighbourhood. The second reading follows your position.':'参考距离从太阳邻域算起，当前距离随你的位置变化。'}</p>
    <dl><div><dt>{t("采用的参考距离")}</dt><dd>{t("约 ")}{number(referenceDistance*3.26156)}{t(" 光年")}</dd></div>
      <div className="star-detail-current"><dt>{t("距当前观察者")}</dt><dd>{t("约 ")}{number(distance*3.26156)}{t(" 光年")}</dd></div></dl>
    </>}
    {target.aliases.length>0&&<p className="star-detail-source">{t("其他名称与目录写法：")}{target.aliases.join(' / ')}</p>}
    {target.image?<div className="object-source"><p>{t("照片署名：")}{target.image.creditShort}</p>
      <a href={target.image.sourcePage} target="_blank" rel="noreferrer">{t("查看原始观测照片与说明 ↗")}</a>
      <p>{t("照片是从太阳附近观测得到的二维图像，当前三维穿行中的内部形态仍是近似。照片中的星点不能逐个当成已载入的恒星资料。")}</p></div>:
      <p className="object-source">{t("此天体采用目录参数绘制简化轮廓，当前没有绑定观测照片。")}</p>}
    {link && <CopyViewButton link={link}/>}
    <a className="object-model-link" href="/data/SCIENCE_DISPLAY_UPDATE.md" target="_blank" rel="noreferrer">{t("查看模型与数据说明")}</a>
  </aside>;
}
