<div align="center">

<a href="https://nightflight.xelope.fun/">
  <img src="public/brand/logo-starboat.webp" width="112" alt="银河夜航：星舟标志" />
</a>

# 银河夜航

**Galactic Nightflight**

### 同一片银河，不同的星空。

如果站在银河另一处的星球上，抬头望见的是怎样的星空？

**[访问网站](https://nightflight.xelope.fun/) · [进入观星平台](https://nightflight.xelope.fun/observe) · [English](README.en.md)**

浏览器中运行 · 三维空间漫游 · 实测星表与模型 · MITNC-1.1

</div>

[![银河全景，摄影 ESO/S. Brunier](public/brand/milky-way-1920.webp)](https://nightflight.xelope.fun/)

<sub>项目首页使用的银河全景照片 · © ESO/S. Brunier · <a href="https://www.eso.org/public/images/eso0932a/">原始影像</a> · 知识共享署名 4.0（CC BY 4.0）</sub>

---

**[项目介绍](#项目介绍) · [实际界面](#实际界面) · [功能一览](#功能一览) · [开始观星](#开始观星) · [数据与模型](#数据与模型) · [本地运行](#本地运行) · [参与项目](#参与项目) · [许可证](#许可证)**

## 项目介绍

银河夜航是一个以观察者位置为起点的三维星空模拟器。你可以留在太阳附近辨认熟悉的恒星，也可以前往银河内侧、外盘或盘面上方，再看同一片银河。

移动时，程序根据天体与观察者的三维相对位置，重新计算天空中的方向、距离和亮度；银河的连续辉光与尘埃遮挡也随观察位置重新求解。晨昏、大气和感光设置则决定这片星空如何呈现。

项目把实测数据、统计模型与艺术素材分别标明。它适合探索与直观理解；目前仍是交互式近似模拟，科学范围见下方[说明](#科学范围与限制)。

| 在线入口 | 内容 |
| --- | --- |
| **[nightflight.xelope.fun](https://nightflight.xelope.fun/)** | 中文首页，项目介绍与星空穿行动效 |
| [直接观星](https://nightflight.xelope.fun/observe) | 全屏天幕与观察工具 |
| [English homepage](https://nightflight.xelope.fun/en) | 英文首页，观星平台支持中英文切换 |
| [备用地址](https://galactic-sky-physics.blush-eel-3740.chatgpt.site/) | 同一网站的原始托管地址 |

网站已公开，可通过链接访问，无需安装。

## 实际界面

以下截图来自当前源码的实际操作页面。[英文版说明](README.en.md)使用英文界面截图。

网站“使用”区域提供真实操作动图，只播放当前可见的演示，也可切回静态图：[转动视线](public/guide/look.gif) · [位置跳转](public/guide/move.gif) · [天体查询](public/guide/inspect.gif)。

### 移动到银河的另一处

打开「位置」，选择「内银河」。星图上的标记和下方坐标会随观察点一起移动。选择「朝向」可以单独转动镜头。

[![位置跳转：已选中内银河，观察者坐标和天幕随之更新](public/guide/position-jump.jpg)](public/guide/position-jump.jpg)

### 调整大气与显示亮度

在「观测 → 环境」中选择无大气、晴朗或轻雾，调整地平倾角与当地晨昏。切到「感光」可以调节相机曝光。

[![环境设置中的大气、地平与晨昏选项](docs/images/atmosphere.jpg)](docs/images/atmosphere.jpg)

### 搜索恒星，再查看它的数据

打开「搜索」，输入「天狼星」。选中后，资料卡顶部显示距观察者的距离和模拟视星等，下方保留太阳邻域的目录值。换个位置再查一次，比较两组读数。

<table>
  <tr>
    <td width="50%"><strong>输入名称，找到目标</strong></td>
    <td width="50%"><strong>定位目标，查看资料</strong></td>
  </tr>
  <tr>
    <td><a href="docs/images/object-search.jpg"><img src="docs/images/object-search.jpg" width="480" alt="输入天狼后，搜索结果显示天狼星及其目录编号" /></a></td>
    <td><a href="public/guide/star-details.jpg"><img src="public/guide/star-details.jpg" width="480" alt="天狼星被选中，右侧展示实测恒星数据与当前距离" /></a></td>
  </tr>
</table>

点击任一图片可放大阅读。搜索也支持英文名称和已加载目录的编号。

中文星名与别名现覆盖 2,455 颗已有实测恒星。搜索“勾陈一”“北极星”“Polaris”或“HIP 11767”会定位同一对象；资料卡包含别名、目录编号、赤经赤纬、距离、星等和光谱。名称交叉匹配来源于 [Stellarium 中国星空文化](public/data/chinese-star-names-source.json)，不改变物理星表的位置或距离。

晴朗与轻雾模式支持[大气闪烁](public/data/stellar-scintillation.md)，越接近地平线越明显。默认可见光相机从 0 档曝光开始，在「观测 → 感光」或按 C 可以比较两档色彩。观测映射保留更多弱光细节，沉浸增强突出星色冷暖与银带明暗。两档使用相同的消光计算。「数据」面板会分别列出全天样本中的星表记录和模型星点。切到「仅用星表」，程序会在任意位置从完整的 Gaia 明亮样本中筛选恒星，并关闭统计星点和统计背景星系。银河弥散光仍由模型计算。

### 查看星云特写与影像来源

打开「图鉴」，选择「猎户座大星云 M42」。镜头会对准星云，资料卡提供距离、别名和原始影像链接。还可在这里查看星团与星系。

[![猎户座大星云相机特写，右侧展示天体距离和观测照片来源](docs/images/nebula-details.jpg)](docs/images/nebula-details.jpg)

<sub>截图中的星云影像：© ESO/G. Beccari · <a href="https://www.eso.org/public/images/eso1723a/">原始照片</a> · 知识共享署名 4.0（CC BY 4.0）。相机特写中的照片色彩不代表裸眼颜色。</sub>

## 沿准星飞行

拖动星空对准你想去的方向，按住 `W`。准星朝向银盘上方时，观察点也会离开银盘。松手悬停，按住 `S` 后退。手机上点「飞行」，一根手指按方向键，另一根手指可以同时拖动星空。手动移动保持原有视场角。

想看看飞过一颗黑洞是什么样，可以打开「图鉴」，选「人马座 A*」，点「掠过天体」。途中可按空格停下，点「锁定」，再按住 `A` 或 `E` 环绕观察。点「停留」继续在当地观测，点「返回」回到出发点。直接飞到同一位置也能看到吸积盘。

[飞行与近距离成像说明](public/data/space-flight.md)列出 15 个飞行目标、数值范围、观测依据和三维示意的局限。

## 功能一览

| 功能 | 可以做什么 |
| --- | --- |
| **空间漫游** | 在七个银河预设位置间跳转，或用位置图与距离、角度控件调整观察点。恒星逐颗重新投影。在「位置」中复制视角链接，可以恢复银河坐标、镜头、时间和图层。在黑洞近景和深空图鉴中调整镜头后，刷新可恢复目标和倍率，也可从资料卡复制链接。地球观测的地理坐标不会写入链接。 |
| **方向与追踪** | 拖动天幕、调整视场角，快速看向银河中心、外围或盘面上下。在「位置」中打开「锁定银心」，换地点时镜头会跟随银心。拖动天空即可解锁。 |
| **时间推进** | 播放、暂停、倒放，以每现实秒 1–100,000 模拟年的速度预览运动；可让观察者随近似轨道运动。 |
| **地球观测** | 选择经纬度和 UTC 时间，按当地地平坐标转向。播放时可保持当地朝向，观察星空随地球自转移动。 |
| **晨昏与大气** | 切换无大气、类地晴空和轻雾，调整当地恒星的高度与方位，比较深夜、暮光和白昼。 |
| **感光响应** | 比较裸眼、暗适应、可见光相机与近红外显示；分别控制观测影像和沉浸增强。 |
| **天体查询** | 按名称或目录编号搜索已加载天体；点选实测恒星、星云、星团和星系，查看可用数据与来源。 |
| **银心** | 打开「数据」对照当前视线与银心方向的[可见光和近红外透光率](public/data/dust-surveys.md)。「位置」可直达距银心 20 pc 的核星团视点。 |
| **黑洞近景** | 进入近景后，可以侧看、俯看、查看阴影特写，或隐藏吸积盘，用网格观察光线偏折。选择其他图鉴目标时自动退出近景。资料卡内可缩放，点击视场角可让目标重新完整入镜。 |
| **我的收藏** | 点击天体资料右上角的星标即可收藏。打开“搜索天体 → 我的收藏”，再次定位恒星、太阳、星云、星团、星系或黑洞。收藏的天体编号保存在当前浏览器。 |
| **深空巡游** | 依次看八个天体，也可从“全部站点”选图跳转。退出巡游会恢复出发时的视角和观察设置。“在此观星”会保留当前画面并打开天体资料。 |
| **星空留影** | 点击相机图标预览并保存 PNG。图片带有视场角、朝向和入镜照片的来源，自动隐藏操作界面。合成和保存都在浏览器内完成。 |
| **沉浸观察** | 收起面板。在支持的浏览器中，还可切到全屏。按 `Esc` 或点击“显示控制”返回。 |
| **星空配乐** | [《日光之外》](public/music/README.md)包含 12 首电子与管弦配乐，共 28 分 15 秒。首页可试听主题曲，进入观测台后继续播放。默认按区域连播，也可以选专辑顺序、单曲循环或曲间留白。 |

首页用 ESO/S. Brunier 拍摄的银河全景，配合模拟行星、云层与日出光晕。开场动画可以暂停。系统设置为“减少动态效果”时，首页使用静帧，巡游也会等你主动播放。

## 开始观星

观星平台右上角可切换「English / 中文」，保留当前位置、视角与模拟时间。[直接进入英文观星平台](https://nightflight.xelope.fun/observe?lang=en)。

1. **转动视线。** 打开[观星平台](https://nightflight.xelope.fun/observe)，拖动天幕。捏合或滚动鼠标滚轮即可缩放，轻点视场读数恢复初始视场角。问号按钮可以重新打开七步教程。
2. **换个位置。** 打开「位置」，从太阳邻域前往内银河或盘面上方。拖动星图会回到银河盘面，想离开盘面可再调整角度。
3. **比较观察条件。** 在「观测」中调整感光、晨昏和大气。先暂停时间比较静态视差，再播放观察运动。点击时间读数可调速。

要直接开始巡游，可在当前站点打开 `/observe?tour=m42`。每站停留 18 秒。天幕获得焦点时，按空格暂停或继续，按左右方向键切换站点。拖动或缩放会暂停巡游。网址保留站点编号，重新打开时会从默认观察位置看向该天体。

### 七个银河出发点

| 位置 | 适合探索 |
| --- | --- |
| **太阳邻域** | 从熟悉的星空开始，搜索与点选实测恒星。 |
| **内银河** | 向内部移动，比较附近恒星的相对方向与亮度。 |
| **核球附近** | 从略高于盘面的位置观察银河中央区域。 |
| **外盘深处** | 从外围回望银河，比较前景恒星与连续星光。 |
| **盘面上方** | 离开盘面，观察银河带的形状与尘埃遮挡变化。 |
| **盘面下方** | 从相反一侧仰望盘面，比较尘埃投影与旋臂轮廓。 |
| **银河对侧** | 来到太阳所在位置的另一侧，换一个方向看银河。 |

「位置」还提供「地球观测」。地球模式使用当地地平坐标和独立的日历时钟。地景为示意素材，无法反映所选地点的真实地形。

### 常用操作

| 操作 | 效果 |
| --- | --- |
| 按住并拖动天幕 / 触摸拖动 | 转动视线 |
| 鼠标滚轮、双指捏合或加减按钮 | 缩放视场 |
| 单击可查询天体 | 打开恒星或深空天体资料 |
| `/` | 打开天体搜索 |
| `Esc` | 关闭搜索或天体选择 |
| 方向键、`+` / `-` | 天幕获得焦点后，转向或缩放 |
| `F` | 打开或收起飞行控制，保留当前位置 |
| `W` / `S`、`A` / `D`、`Q` / `E` | 前进或后退、左右平移、下降或上升。锁定天体后，横向和纵向移动改为环绕 |
| `[` / `]`、空格 | 飞行时减速或加速、立即停下。自动航程中拖动可接管方向 |
| “锁定中心” | 移动位置或推进时间时持续追踪中心 |
| “新手教程” | 重新打开引导；完成记录保存在当前浏览器 |

想自由转向时，关闭中心锁定。找不到目标时，先确认它是否在已加载目录中，以及是否位于当前地平线以上。

## 观测影像

项目使用有来源记录的天文照片丰富首页，并为部分深空天体提供可关闭的影像层。观星平台按天体方向和角尺度投影这些照片。下面展示的是项目所用观测素材。

<table>
  <tr>
    <td width="50%"><a href="https://www.eso.org/public/images/eso1723a/"><img src="public/deep-sky/orion-nebula-wide.jpg" width="480" alt="猎户座大星云观测照片" /></a></td>
    <td width="50%"><a href="https://esahubble.org/images/heic1502b/"><img src="public/deep-sky/andromeda-wide.jpg" width="480" alt="仙女座星系观测照片" /></a></td>
  </tr>
  <tr>
    <td><strong>猎户座大星云</strong><br />© ESO/G. Beccari · CC BY 4.0</td>
    <td><strong>仙女座星系</strong><br />NASA, ESA, Digitized Sky Survey 2<br />Acknowledgement: Davide De Martin · CC BY 4.0</td>
  </tr>
</table>

曝光、波段与显示处理会影响照片的颜色；照片色彩不能直接视为裸眼所见。完整来源与许可见 [第三方声明](THIRD_PARTY_NOTICES.md)。

## 数据与模型

程序先计算“天体位置 − 观察者位置”，得到相对方向与距离；再结合恒星光度、沿途尘埃、观察条件和相机姿态，得到屏幕上的星空。

| 组成 | 当前内容 | 依据与用途 |
| --- | --- | --- |
| **实测亮星** | 7,369 颗具有可用距离的亮星 | 耶鲁亮星表整理数据与 Hipparcos 距离，补充明亮端。见[来源记录](public/data/bright-star-catalog-source.json)。 |
| **Gaia 实测样本** | 69,421 颗恒星 | 盖亚第三批数据发布（Gaia DR3）的明亮子样本，包含三维位置与三维速度。完整目录可查询，选中的记录按实测坐标绘制；不会把局部取样整体当作银河密度分布。见[筛选与来源](public/data/gaia-dr3-bright-6d-source.json)。 |
| **统计模型恒星** | 184,320 个大尺度示踪点，另有局部星点 | [大尺度模型](lib/rendering/model-star-catalog.ts)覆盖薄盘、厚盘、棒与核球、核区和恒星晕。远离太阳时，[近景模型](public/data/resolved-foreground.md)按光度分组补充距离观测点最多 225 秒差距的恒星。模拟星没有真实星表编号。 |
| **银河连续光与尘埃** | 三维发光与消光积分 | [太阳邻域与内银盘的重建资料](public/data/dust-surveys.md)约束尘埃分布，模型补足空缺。「数据」面板显示视野中心不同距离的可见光和近红外透光率估计。 |
| **银河系外天体** | 近邻星系目录与 2,048 个统计背景星系 | 目录目标有观测依据，统计背景不对应逐个已确认的真实星系。见[目录实现](lib/rendering/extragalactic-catalog.ts)。 |
| **黑洞与引力** | 人马座 A*、天鹅座 X-1、M87* | 默认非零自旋；近景积分克尔光线轨迹，结合相对论薄盘、热辐射频移与差速流纹。黑洞位置随银河时间更新，近景镜头跟随；支持往返与曝光恢复。银河轨道使用盘、核球、暗物质晕与中心黑洞的合成引力势。见[黑洞物理模型](public/data/black-hole-physics.md)。 |
| **影像与地景** | 8 幅深空照片、2 幅 EHT 射电图、生成的标志与岩石地貌 | 照片作为影像层；地貌属于假想行星环境。见[素材声明](THIRD_PARTY_NOTICES.md)。 |

以上数字是当前目录或模型规模，不代表每个视野的可见数量，也不代表完整银河星表。模型恒星是统计样本，不能作为真实天体身份查询的依据。

### 科学范围与限制

- **覆盖范围有限。** 当前使用观测子样本与参数化模型，尚未完成全银河星数、不同观测波段和绝对光通量的一致标定。
- **运动用于预览。** 恒星采用固定初速度外推，观察者使用近似引力势中的轨道积分。长时间推进不能视为逐星高精度轨道预测。
- **大气与感光采用近似。** 类地大气、暗适应和相机响应用于比较观察条件；它们不代表某个真实地点的天气或具体相机标定。近红外显示也不等同于人眼颜色。
- **深空照片保留二维信息。** 天体中心会随观察位置重新投影，但照片不能还原从任意方向看去的完整内部三维结构。
- **科学核验与画面预览分开。** 仓库保留更严格的科学制品检查；交互模式可运行，不等于所有高精度数据条件已经满足。

更多细节：[科学与显示说明](public/data/SCIENCE_DISPLAY_UPDATE.md) · [数据目录](public/data) · [第三方来源](THIRD_PARTY_NOTICES.md)。

## 本地运行

需要 **Node.js 22.13 或更高版本**（JavaScript 运行环境）与 npm。构建脚本使用 Bash 和 GNU `timeout`；推荐 Linux，Windows 可使用 WSL（Windows 的 Linux 子系统）。其他系统需先提供相同命令。

~~~bash
git clone https://github.com/LopoaySyen/galactic-nightflight.git
cd galactic-nightflight
npm ci
npm run dev
~~~

开发服务会输出本地访问地址。仓库包含运行所需的星表子样本与图片，无需天文服务密钥或数据库。

### 数据服务与计算缓存

- 查询名称和编号时，浏览器使用本地索引。边缘服务通过 `/api/gaia/v1/magnitudes.bin` 提供精简的 Gaia 星等表，按样本序号返回所选星的完整记录。太阳附近的相机、暗适应和近红外视图在首屏可用后按需补入 Gaia 坐标和速度。切到「仅用星表」也会触发读取。绘制时去掉近邻星表已补充的记录，点选时可在本地查回原始行。音乐接口 `/api/music/` 支持按字节读取音频，方便拖动进度。
- [三维尘埃图的重建说明](public/data/dust-surveys.md)列出了输入文件与依赖。更新巡天时先运行 `scripts/build-dust-surveys.py`，更新基础银河场时运行 `node scripts/build-galaxy-field-cache.mjs`。任一数据发生变化后都要重建太阳视点缓存。
- 初始位置使用[三波段辐射与统计星点缓存](scripts/build-observer-sky.mjs)，镜头投影、大气与曝光仍在运行时计算。更改银河发光、恒星族群或尘埃模型后，运行 `node scripts/build-observer-sky.mjs` 更新两份数据。仅修改单项时可用 `--bands-only` 或 `--points-only`。更新缓存时也要同步更改生成脚本与读取端的资源版本号。

### 检查与构建

~~~bash
npm run typecheck
npm run test:core
npm run build
node --test tests/*.test.mjs
~~~

最后一条命令包含构建产物检查，因此放在构建完成后执行。也可以用 `npm test` 一次完成构建与全部测试。

如已安装 Playwright CLI，可针对正在运行的本地站点复查黑洞近景和图鉴的切换。把端口改为本地服务端口。脚本在独立浏览器会话中检查三颗黑洞和八张深空照片的切换、固定视场角下的成像面积、星面点选、飞行与返回，以及手机双指操作和 C++ 软件渲染。设备检查使用 Chromium。

```bash
playwright-cli -s=atlas open http://127.0.0.1:5173/observe
playwright-cli -s=atlas run-code --filename=scripts/check-atlas-navigation.js
playwright-cli -s=atlas run-code --filename=scripts/check-space-flight.js
playwright-cli -s=atlas run-code --filename=scripts/check-flight-devices.js
playwright-cli -s=atlas close
```

### 工程结构

| 位置 | 内容 |
| --- | --- |
| [`app/`](app) | 中文与英文首页、全屏观星平台、页面与交互 |
| [`native/kerr.cpp`](native/kerr.cpp) | 不支持浮点 WebGL 的浏览器通过 WebAssembly 计算黑洞光路。见[计算范围与重建方法](public/data/black-hole-physics.md) |
| [`lib/physics/`](lib/physics) | 坐标、距离、测光、尘埃与动力学 |
| [`lib/observation/`](lib/observation) | 人眼、相机与光传播时间相关计算 |
| [`lib/rendering/`](lib/rendering) | 天球投影、星表、影像合成、后台计算与显卡绘制 |
| [`worker/`](worker) | Cloudflare 请求入口、Gaia 星表查询和音乐分段传输 |
| [`lib/landing/`](lib/landing) | 首页文案、导航与星辰穿行动效 |
| [`public/`](public) | 星表、来源记录、标志、天文照片与地景 |
| [`tests/`](tests) | 物理、交互逻辑、架构与构建输出检查 |
| [`scripts/`](scripts) | 数据生成、构建与公开源码导出工具 |

界面使用 React 与 TypeScript；Vite / vinext 负责开发和构建，生产输出面向 Cloudflare Workers。`dist` 为构建目录。公开托管配置保留通用设置，自行部署时需配置自己的托管项目与域名。

<details>
<summary>维护者：导出公开源码快照</summary>

~~~bash
node scripts/export-public-source.mjs /absolute/path/to/new-directory
~~~

导出工具会排除依赖缓存、构建结果、私有历史和原站点标识，并检查常见凭证格式。目标应为新的独立目录。

</details>

## 参与项目

欢迎通过 [Issues](https://github.com/LopoaySyen/galactic-nightflight/issues) 反馈问题，或提交改进代码。报告显示或性能问题时，请附上浏览器与设备、观察位置、感光和大气设置，以及能重现问题的操作步骤；涉及时间推进时，也请记录流速与模拟时间。

补充天文数据或影像时，请同时给出来源、许可、单位、坐标系和适用范围。修改物理或投影逻辑时，请附上能够验证结果的数值依据或测试。

作者：[LopoaySyen](https://github.com/LopoaySyen) · 项目引用信息：[CITATION.cff](CITATION.cff)

## 许可证

原创代码采用 **[MIT + No Capture（MITNC-1.1）](LICENSE)**。第 2 条根据相关机构的 AI 研究限制和模型访问政策界定排除对象。其他使用者可依照条款使用、修改、分发和商用。复制或分发时，须保留版权声明、许可全文、SPDX 标识及相关署名。

第三方星表、照片与依赖保留各自的许可，使用或再分发时请查看相应来源。

[版权与来源](NOTICE) · [第三方声明](THIRD_PARTY_NOTICES.md) · [使用与引用说明](COMMERCIAL-LICENSING.md)

---

<div align="center">

**[出发观星 ↗](https://nightflight.xelope.fun/observe)**

[中文](README.md) · [English](README.en.md)

</div>
