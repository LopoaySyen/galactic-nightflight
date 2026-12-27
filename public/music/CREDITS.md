# 日光之外 · 制作与来源

《银河夜航》现有 12 首器乐曲均使用 OpenAI Sound 为本项目生成。弦乐、圆号、木管、合成器和电子节拍都是生成的声音。没有现场乐团录音，也没有混入原曲库的录音或钢琴采样。

制作中保留原立体声声场与乐句的强弱变化，剪辑段落，使用 26 Hz 高通滤波并逐曲调整增益。起音淡入约 0.12 秒，常规尾音淡出 3.5 秒。《古老的光》尾音淡出 2.4 秒，银河外围三首延长到 5.5 秒。

交付格式为双声道 MP3，48 kHz，256 kb/s。用 FFmpeg 复核成品时，整曲响度介于 −21.52 和 −20.69 LUFS 之间，最高真峰值为 −3.72 dBTP。播放时另有主音量和换区过渡。

安装 FFmpeg 与 FFprobe 后，在仓库根目录执行 `python scripts/check-nightflight-audio.py`。程序解码每首 MP3，检查曲目表中的时长与文件大小、声道数、采样率、综合响度和真峰值，结果写入 `output/audio-quality.json`。

## 历史素材

仓库保留早期钢琴版的制作脚本及 [Alexander Holm 录制的 Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander)，采样许可为 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。历史脚本对采样进行重采样、起音和尾音调整、低通滤波、声像收窄和混响处理，输出在 `output/legacy-piano`。当前播放器只使用[本专辑](README.md)。

## Production notes

All twelve instrumental pieces were generated with OpenAI Sound for *Galactic Nightflight*. The electronic and orchestral timbres are synthetic. Edits include trimming, high-pass filtering, fades and individual gain adjustments. The released stereo MP3s have been checked after encoding. Archived piano materials are separate from the current album.
