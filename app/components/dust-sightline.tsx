import type { Vector3 } from "@/lib/physics/vector";
import type { ObservationMode, ViewCamera } from "@/lib/rendering/contracts";
import { sightlineTransmission } from "@/lib/rendering/galaxy-radiance";
import { dustCoverage } from "@/lib/rendering/dust-surveys";
import { createCameraBasis } from "@/lib/rendering/projection";
import { useObservationLanguage } from "./observation-language";

function LightLevel({ fraction }: { fraction: number }) {
  const percent = fraction * 100;
  const label = percent < 1 ? "<1" : percent > 99 ? ">99" : percent.toFixed(0);
  return <td>
    <span>{label}%</span>
    <div aria-hidden="true"><i style={{width: percent + "%"}} /></div>
  </td>;
}

export function DustSightline({ position, camera, mode, setMode, surveys }: {
  position: Vector3;
  camera: ViewCamera;
  mode: ObservationMode;
  setMode: (mode: ObservationMode) => void;
  surveys: Uint8Array | null | undefined;
}) {
  const { language, locale } = useObservationLanguage();
  const en = language === "en";
  const infrared = mode === "near-infrared";
  const direction = createCameraBasis(camera).forward;
  const rows = surveys === undefined ? [] : sightlineTransmission(position, direction);
  const distance = rows.at(-1)?.distance ?? 0;
  const coverage = dustCoverage(position, direction, distance);
  const sources = [
    coverage.local > .01 && (en ? "Local map" : "太阳邻域巡天"),
    coverage.inner > .01 && (en ? "Inner disc map" : "内银盘巡天"),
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
    {surveys === null && <p role="status">{en ? "Dust maps unavailable. This table uses the disc model." : "巡天数据暂不可用，表中读数按银河模型估算。"}</p>}
    {distance > 0 && <details className="dust-method">
      <summary>{sources}</summary>
      <p>{en
        ? "These are the main sources along the first 3,000 pc. Surveys reconstruct dust from the Sun. Gaps use a disc model. The result depends on the spacing of the survey samples."
        : "这里列出前 3,000 pc 沿途的主要依据。巡天从太阳附近重建尘埃分布，缺少数据的区域用模型补足。测点间距会影响估算结果。"}</p>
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
