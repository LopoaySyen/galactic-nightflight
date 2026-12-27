# 远离太阳后，星空从哪里来？

从太阳方向筛选的星表无法给出内银河任意位置的完整近景。观测台把能追溯到目录的恒星和模拟星点分开显示。点选模拟星可以读到当前距离和视星等，模拟星没有星表编号。

## 读懂「数据」面板

| 选项 | 如何取样 |
| --- | --- |
| 星表与模型 | 保留亮星和近邻星等实测参照。太阳周围的局部样本按观测点到太阳的距离加权，在 100 至 1,000 秒差距之间逐步淡出。其他区域由大尺度示踪点和近景恒星补充。 |
| 仅用星表 | 关闭统计星点和统计星系，允许完整的 Gaia 明亮样本参与筛选。远离太阳时，参与计算的星表记录可能更多，但大部分太暗，或集中在太阳所在的方向。 |
| 全天星点样本 | 当前一轮计算保留的全天候选星点。镜头视场、星等阈值、大气和地形还会影响画面中能看到的数量。可搜索的目录记录另行统计。 |

两种模式都保留由辐射和消光共同计算的银河光带。暗带来自尘埃对背景星光的衰减。太阳附近与内银盘采用[两份巡天重建](dust-surveys.md)，空缺处使用空间模型。无法逐一定位小尺度云团。近红外视图使用假彩色，三个通道分别采用可见光消光的 \(0.16\)、\(0.26\)、\(0.43\) 倍。星点和星系沿用光学光度，按中间通道估算衰减。星表的参考亮度已计入朝向太阳的消光，换视点时程序先扣除这段模型消光，再加入新视线的消光。近红外等效星等用于比较尘埃遮挡，不具备实测红外星等的精度。

## 近景恒星

近景模型将空间分成固定网格。每颗星的初始坐标、速度、星等和近似色温由它所在的网格、光度组和组内序号决定。转动镜头不会重新抽样。每一组都有自己的采样半径，边缘按光通量渐隐。太阳附近为实测星表留出空间。远处罕见的高光度恒星和核区仍由大尺度模型处理。

| 绝对星等组中心 \(M_V\) | 半径 20 秒差距内的参考数量 | 近景采样半径（秒差距） |
| --- | --- | --- |
| 0 | 3.3 | 225 |
| 1 | 11.3 | 150 |
| 2 | 16.7 | 108 |
| 3 | 35.3 | 78 |
| 4 | 54.5 | 55 |
| 5 | 80.4 | 40 |
| 6 | 192 | 26 |

前四组使用 [Flynn 等人（2006）表 3](https://arxiv.org/pdf/astro-ph/0608193#page=3)给出的局部光度函数和主序星比例。后三组取自项目的[亮星表](bright-star-catalog-source.json)和[近邻补充](nearby-stars-source.json)。按各组较暗边界和视星等上限 \(6.5\) 计算取样距离，三个球内分别有 108、40、24 条记录，按体积折算到同一半径。数据并不完备。程序将各组数量按当地薄盘、厚盘和棒状核球的相对密度缩放，这一步属于统计外推。

## 星光和尘埃

为减少重复计光，弥散光积分按光度组扣除近景星光的期望份额。每组份额为

\[
f_i = \frac{N_i\,10^{0.4(4.82-M_{V,i})}}{(4\pi/3)\,20^3\,0.056}.
\]

这里 \(N_i\) 是表中参考数量，太阳绝对星等 \(4.82\) 和局部光度密度 \(0.056\,L_{\odot,V}\,\mathrm{pc}^{-3}\) 取自 [Flynn 等人（2006）](https://arxiv.org/pdf/astro-ph/0608193#page=6)。各组扣除比例在采样半径的最后四分之一逐渐降到零。核区辐射单独计算。这是群体均值近似，逐星光度和波段颜色均未完成绝对标定。

普通近景星的消光在同一三维尘埃场上积分，沿视线插值间隔为 16 秒差距的网格。模型按初始速度线性传播这些恒星。跨越百万年的视图用于比较运动趋势，无法精确预报单颗星的轨道。

## 核星团

在银心附近另用 49,152 个统计样本描绘[核星团](galaxy-structure-and-gravity.md)，取样椭球的长半轴为 36 pc。对距离观察者 14 pc 以内的这些区域，弥散层最多扣除 \(98.5\%\) 的核星团发光量，改用统计星点呈现。扣除比例在 14 至 90 pc 之间平滑降至零。该比例用于衔接远景与近景，尚未标定为星团的真实可分辨光度比例。

星点按初始半径、黑洞质量与该半径内的星团模型质量估算绕转速率，再按相位更新位置。消光使用 3 pc 网格。亮度和颜色来自简化族群，不能据此辨认人马座 A* 周围已命名的恒星，或预测单星的真实轨道。

## Reading the foreground

**With model** combines catalogue anchors with Galactic tracers and a volume sample around your viewpoint. The local survey fades with distance from the moving Sun. **Catalogue only** selects from the full bright sample and disables simulated stars and galaxies. Both modes retain the diffuse light calculation. [Two dust maps](dust-surveys.md) constrain the local volume and inner disc. A model fills the gaps. All-sky counts are candidates before field-of-view, visibility and horizon cuts.

The table gives the central absolute magnitude, local count per 20 pc sphere and sampling radius in pc. The first four bins follow [Flynn et al. (2006), Table 3](https://arxiv.org/pdf/astro-ph/0608193#page=3). The last three use volume-scaled counts from the bundled bright and nearby catalogues. Density scaling away from the solar neighbourhood is approximate. Stable spatial cells preserve parallax. The model deducts expected foreground light from the diffuse component and integrates dust along each sight line. It does not identify individual remote stars or clouds. The false-colour infrared view keeps optical luminosities and reduces interstellar extinction for stars and galaxies to 0.26 of the model optical value. The readout is a dust comparison, not calibrated infrared photometry. Long-term stellar motion uses linear extrapolation.
