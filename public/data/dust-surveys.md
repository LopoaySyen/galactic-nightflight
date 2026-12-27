# 星光穿过银河尘埃后还剩多少？

用「数据 → 星际尘埃透光率」查看画面中心。每一行都假设有一颗恒星位于标注的距离。转动相机、移动观察者或切换波段，就能比较不同视线。

表里的数值只计入星际尘埃。假设同一颗星放在相同的距离，移除视线上的尘埃后收到的光为 100%。它的亮度还会受距离、光谱和大气影响。拍照曝光、暗适应和显示器亮度都不会改变表中的数值。

[ESO 的可见光与红外对照](https://www.eso.org/public/images/eso0949i/)展示了银心附近的同一片天空。两幅图中都能认出一些明亮的近星，红外画面还显出原本被遮住的远星。尘埃在这里主要遮挡和改变背景星光的颜色。模拟没有把它当成均匀发光的雾，也没有计算散射进入视线的光或尘埃的热辐射。

## 如何估算

对每条视线，程序把观察者到恒星之间的单位距离消光量积分为 \(A_V\)，单位为星等。透光率为 \(T_V = 10^{-0.4 A_V}\)。数值为 1 星等时，约有 40% 的光通过。近红外比较采用项目假彩色中间通道的近似值 \(A_{\mathrm{IR}} = 0.26 A_V\)，不同滤光片和消光律会给出不同结果。

例如，观察者在 \((-3244,0,0)\) pc、朝向银经 \(-5.8^\circ\)、银纬 \(5.7^\circ\) 时，模型给出以下估计。这里只能比较量级，读数随视线和所用尘埃图而变。

| 距离 | 可见光 | 近红外 |
| --- | ---: | ---: |
| 200 pc | 70% | 91% |
| 1,000 pc | 38% | 78% |
| 3,000 pc | 23% | 68% |

这个视点在太阳朝银心方向约 5,033 pc 处。两份巡天都从太阳附近观测，无法直接拍到该处看到的天空。从太阳正对银心时，项目估计约 26 星等，与 [Genzel、Eisenhauer 和 Gillessen 的综述](https://doi.org/10.1103/RevModPhys.82.3121)提到的约 30 星等量级相符。这一条视线不能校准其他方向。

## 三维图的来源

坐标以银心为原点，太阳在 \((-8277,0,0)\) pc。正 X 轴从太阳指向银心，正 Y 轴指向银经 \(90^\circ\)，正 Z 轴指向银北极。网格间距只是渲染时的采样尺度，原始测量的距离分辨率和置信度随位置而变。

| 范围 | 资料和项目处理 |
| --- | --- |
| 太阳附近 | [Edenhofer 等的三维重建](https://arxiv.org/abs/2308.01295)，采用[数据集 v1.0](https://zenodo.org/records/8187943) 的 HEALPix 后验均值。沿半径插值，最内层把积分值均摊至第一个径向边界，按 [\(A_V \simeq 2.8 E_{\rm ZGR}\) 的近似换算](https://doi.org/10.3847/1538-4357/ad7264)。每个 16 pc 网格单元取八个子点平均，在距离 1,232 pc 或盘面高度 560 pc 之前渐隐。 |
| 内银盘 | [Marshall 等，2006](https://arxiv.org/abs/astro-ph/0604427) 的 [VizieR 表 1](https://doi.org/10.26093/cds/vizier.34530635) 共有 64,881 条视线，银经覆盖 \(-100^\circ\) 至 \(100^\circ\)，银纬覆盖 \(-10^\circ\) 至 \(10^\circ\)。项目在 100 pc 间隔上对累计 \(K_s\) 消光作差分，采用 \(A_V \simeq 10 A_{K_s}\) 的简化比例。平滑加权后转成间距为 64、64、20 pc 的三维网格。距离倒退的记录只保留此前的递增部分。 |
| 资料空缺、盘外及中心核区 | 采用弥散盘、旋臂、分子层和银心核区组成的空间模型。分子层采用 [McMillan 2017，式 4 和表 1](https://arxiv.org/pdf/1608.00971#page=3) 的径向与垂直尺度。部分物质按四条旋臂重新分配。银心核区另用径向 100 pc、垂直 18 pc 的高斯分量。消光归一化、旋臂起伏和核区形状都是项目近似。 |

两份重建估算的是同一批尘埃。程序优先采用太阳附近的重建，在交界处以权重插值，避免把两份结果和模型叠加。内银盘图只使用向银心一侧的有效范围。稀疏区、每条视线的最后一个测点、距离太阳约 12.7 kpc 的外边界和高纬边缘逐渐过渡到模型。近红外星样本在强消光下也会变得不完整，因此距银心 280 至 100 pc 之间逐渐转入中心模型。更小的云团可能没有被分辨，重建误差也可能使结构沿太阳视线拉长。

模拟星点和银河背景在同一个三维场中计算消光。实测星的参考星等已经包含太阳视线上的遮挡，换视点时先扣除这个方向的估计消光。星光只累积到目标为止。弥散光逐段累积，前景发出的光不受后方尘埃影响。相机映射单独处理显示亮度。巡天文件加载失败时，「数据」面板会提示当前读数来自模型。

## 为什么读数会变

原始资料在天球上划分得很细，距离测点却较稀疏。逐条视线插值会把结构沿太阳视线拉长，离开银盘时尤其明显。项目在内银盘的水平面内对消光量和权重分别做高斯平滑。两种核的标准差为 128 和 256 pc。相邻视线的距离测点越密，较窄核的权重越大。这是显示模型的取舍，既会减弱假条纹，也会抹去部分真实小结构。没有对盘面垂直方向和太阳邻域重建套用这一步。

上方示例中，若只对原始角度和距离网格插值，1,000 pc 处得到约 55%，按上述空间尺度合并相邻测点后约为 38%。这两个结果反映了同一组观测对处理方式的敏感性，不能解释成误差上下限。面板展开项列出沿途平均混合权重超过 1% 的来源。它只说明用了哪些资料，不能用来估计可信度。

## 数据文件与重建

运行时只读取本站的 `dust-surveys-v1.bin.gz`。图集按 `lib/rendering/dust-grids.json` 排列，共 2,048 × 3,008 个双通道像素。第一通道按每秒差距 0.25 星等为上限作平方根编码，第二通道存放与模型插值的权重。CPU 和 WebGL 都在编码空间内插值，再还原单位距离消光量。

1. 从 [VizieR 下载 TSV](https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=J/A%2BA/453/635/table1&-out.max=unlimited&-out=GLON,GLAT,nb,r1,ext1,r2,ext2,r3,ext3,r4,ext4,r5,ext5,r6,ext6,r7,ext7,r8,ext8,r9,ext9,r10,ext10,r11,ext11,r12,ext12,r13,ext13,r14,ext14,r15,ext15,r16,ext16,r17,ext17,r18,ext18,r19,ext19,r20,ext20,r21,ext21,r22,ext22,r23,ext23,r24,ext24,r25,ext25,r26,ext26,r27,ext27,r28,ext28,r29,ext29,r30,ext30,r31,ext31,r32,ext32,r33,ext33)，保存为 `marshall.tsv`。字段依次为 `GLON, GLAT, nb` 和 33 对 `rN, extN`，保留表头和单位。
2. 从 [Zenodo 的数据集 v1.0](https://zenodo.org/records/8187943) 获取 `mean_and_std_healpix.fits`。使用均值、径向网格和内层积分均值，不对后验样本作随机抽取。
3. 在带有 NumPy、SciPy、Astropy 和 astropy-healpix 的 Python 环境中，从仓库根目录依次执行下面的命令。后两个命令需要支持 TypeScript 类型剥离的 Node.js。

```sh
python scripts/build-dust-surveys.py marshall.tsv mean_and_std_healpix.fits
node scripts/build-galaxy-field-cache.mjs
node scripts/build-observer-sky.mjs
node --test tests/dust-surveys.test.mjs tests/galaxy-field-cache.test.mjs tests/solar-sky.test.mjs
```

Edenhofer、Zucker、Frank、Saydjari、Speagle、Finkbeiner 和 Enßlin 的原始数据采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。本项目进行了换算、降采样、裁剪和编码。内银盘数据由 Marshall、Robin、Reylé、Schultheis 和 Picaud 提供，感谢法国斯特拉斯堡 CDS 的 VizieR 服务。原始数据保留各自的权利与[来源条款](https://cds.unistra.fr/legals/)。

## Reading the estimates

The Data panel compares dust transmission towards the centre of the view. Each row places a hypothetical star at that distance. It excludes the atmosphere, geometric dimming and screen exposure. The near-infrared column represents the middle channel of a simulated composite. The two Sun-based reconstructions above are blended with an analytic model where coverage runs out. Local data take priority. A grid cell is a rendering sample, not a resolved cloud. Views from elsewhere in the Galaxy and the transmission percentages are estimates.
