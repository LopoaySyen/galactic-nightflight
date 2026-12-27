import type { Vector3 } from "@/lib/physics/vector";
import type { ObservationMode, ViewCamera } from "@/lib/rendering/contracts";
import { lensView } from "@/lib/physics/gravitational-lensing";
import { compactObjectsById } from "@/lib/rendering/compact-object-catalog";
import { fluxRatioFromMagnitudeDifference } from "@/lib/physics/photometry";
import { INFRARED_EXTINCTION_RATIO, integrateVisualExtinctionMagnitude, sightlineTransmission } from "@/lib/rendering/galaxy-radiance";
import { dustCoverage } from "@/lib/rendering/dust-surveys";
import { createCameraBasis } from "@/lib/rendering/projection";
import { useObservationLanguage } from "./observation-language";

function LightLevel({ fraction }: { fraction: number }) {
  const percent = fraction * 100;
  const label = percent < .01 ? "<0.01" : percent < 1 ? percent.toFixed(2) : percent > 99 ? ">99" : percent.toFixed(0);
  return <td>
    <span>{label}%</span>
    <div aria-hidden="true"><i style={{width: percent + "%"}} /></div>
  </td>;
}

const sgrA = compactObjectsById.get('sgr-a-star')!;
export function DustSightline({ position, camera, mode, setMode, surveys, onCentre }: {
  position: Vector3;
  camera: ViewCamera;
  mode: ObservationMode;
  setMode: (mode: ObservationMode) => void;
  onCentre: () => void;
  surveys: Uint8Array | null | undefined;
}) {
  const { language, locale } = useObservationLanguage();
  const en = language === "en";
  const infrared = mode === "near-infrared";
  const direction = createCameraBasis(camera).forward;
  const rows = surveys === undefined ? [] : sightlineTransmission(position, direction);
  const distance = rows.at(-1)?.distance ?? 0;
  const centre = lensView(sgrA,position);
  const column = centre && centre.distance>=.01 && centre.distance<=24000 && surveys!==undefined
    ? integrateVisualExtinctionMagnitude(position,sgrA.positionParsec,Math.max(256,Math.ceil(centre.distance/2))) : null;
  const coverage = dustCoverage(position, direction, distance);
  const sources = [
    coverage.local > .01 && (en ? "Local map" : "太阳邻域巡天"),
    coverage.inner > .01 && (en ? "Inner disc map" : "内银盘巡天"),
    coverage.clouds && (en ? "Nuclear cloud model" : "银心云团估算"),
    coverage.model > .01 && (en ? "Disc model" : "银河模型"),
  ].filter(Boolean).join(" · ");
  return <section className="dust-sightline">
    <h3>{en ? "Starlight through dust" : "星际尘埃透光率"}</h3>
    <p>{en ? "Light from a star at the centre of your view, excluding the atmosphere." : "假设恒星位于视野中心，估算星光穿过尘埃后剩下的比例，不含大气影响。"}</p>
    {surveys === undefined ? <p role="status">{en ? "Loading dust maps…" : "正在载入尘埃图…"}</p> :
      <table aria-label={en ? "Estimated transmission" : "预计透光率"}>
        <thead><tr>
          <th scope="col">{en ? "Distance" : "距离"}</th>
          <th scope="col">{en ? "Visible" : "可见光"}</th>
          <th scope="col">{en ? "Near-IR" : "近红外"}</th>
        </tr></thead>
        <tbody>{rows.map(({distance,visible,infrared}) =>
          <tr key={distance}>
            <th scope="row">{distance.toLocaleString(locale)} pc</th>
            <LightLevel fraction={visible} />
            <LightLevel fraction={infrared} />
          </tr>)}</tbody>
      </table>}
    {centre && column!==null && <>
      <div className="centre-column">
        <span>{en?'To the Galactic Centre':'沿银心方向'} · {centre.distance.toLocaleString(locale,{maximumFractionDigits:2})} pc</span>
        <table aria-label={en?'Transmission to the centre':'从银心到当前位置的透光率'}>
          <thead><tr>
            <th scope="col">{en?'Estimate':'透光率估算'}</th>
            <th scope="col">{en?'Visible':'可见光'}</th>
            <th scope="col">{en?'Near-IR':'近红外'}</th>
          </tr></thead>
          <tbody><tr>
          <th scope="row">{en?'Centre':'银心'}</th>
          <LightLevel fraction={fluxRatioFromMagnitudeDifference(column)} />
          <LightLevel fraction={fluxRatioFromMagnitudeDifference(column*INFRARED_EXTINCTION_RATIO)} />
        </tr></tbody></table>
        <p>{en?'Sgr A*’s shadow spans about ':'人马座 A* 的阴影直径约为 '}
          {(centre.shadowAngle*360/Math.PI*3600).toPrecision(2)}″{en
            ? '. Broad dark lanes trace dust in front of the stars. Near-infrared light passes through more of it.'
            : '。画面里的宽暗带来自前景尘埃对星光的遮挡。近红外能看到更深处的恒星。'}</p>
        <button className="centre-comparison" type="button" onClick={onCentre}>
          {en?'Aim at the centre in space':'在无大气视图中对准银心'}
        </button>
      </div>
    </>}
    {surveys === null && <p role="status">{en ? "Dust maps unavailable. This table uses the disc model." : "巡天数据暂不可用，表中读数按银河模型估算。"}</p>}
    {distance > 0 && <details className="dust-method">
      <summary>{sources}</summary>
      <p>{en
        ? "These are the main sources along the first 3,000 pc. Surveys reconstruct dust from the Sun. Gaps use a disc model. The result depends on the spacing of the survey samples."
        : "这里列出前 3,000 pc 沿途的主要依据。巡天从太阳附近重建尘埃分布，缺少数据的区域用模型补足。测点间距会影响估算结果。"}</p>
      {coverage.clouds && <p>{en
        ? "Sky positions, sizes and some cloud shapes come from surveys. Depths and optical attenuation are estimates."
        : "银心云团的位置、大小和部分轮廓来自巡天，前后距离与遮光程度由模型估算。"}</p>}
      <p>{en
        ? "The infrared view simulates the lower extinction of longer wavelengths. The colours are illustrative."
        : "近红外波长较长，通常能穿过更多尘埃。画面用假彩色显示，方便对照。"}</p>
      <a href="/data/dust-surveys.md" target="_blank" rel="noreferrer">{en ? "Data and method ↗" : "数据来源与计算方法 ↗"}</a>
    </details>}
    <button type="button" onClick={()=>setMode(infrared ? "camera" : "near-infrared")}>
      {infrared ? (en ? "View in visible light" : "切换到可见光相机") : (en ? "Compare in near-infrared" : "对照近红外画面")}
    </button>
  </section>;
}
