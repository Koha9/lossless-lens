LosslessLens (Windows)
======================

1. Extract the whole zip first (do not run from inside the zip).
   请先把 zip 完整解压到任意文件夹（不要在压缩包内直接运行）。
2. Double-click  LosslessLens.exe  (or Start-LosslessLens.bat).
   双击 LosslessLens.exe（或 Start-LosslessLens.bat）。
3. A black window opens and your browser shows the app at the address printed in the window (a free port is chosen automatically).
   会出现一个黑色窗口，并自动打开浏览器页面。
4. Enter your music folder in the page, then select tracks and click Analyze selected. Select all / clear / invert apply to the whole library; the Move / copy button organizes all checked tracks (optionally whole parent folders, with a preview first); the score threshold only affects "Select suspicious".
   在页面里输入音乐文件夹路径，选择曲目后点击 Analyze selected（分析所选）。全选/清空/反选作用于全库；“移动／复制”处理全部已勾选曲目（可选整父目录，执行前先预览）；评分阈值只影响“勾选可疑”。
5. Close the black window to quit.
   关闭黑色窗口即可退出。

Notes / 说明
- No Python needed. 无需安装 Python。
- Windows SmartScreen may warn because the app is unsigned: click "More info" -> "Run anyway".
  因程序未签名，SmartScreen 可能提示：点“更多信息”->“仍要运行”。
- MP3/M4A/OGG etc. may need FFmpeg on PATH. 部分格式需要 FFmpeg。
- Audio never leaves your computer. 音频不会上传。
- Version: run  LosslessLens.exe --version  in a terminal (prints "LosslessLens 0.3.0"); the page footer shows v0.3.0.
  版本：在终端运行 LosslessLens.exe --version（输出 LosslessLens 0.3.0），页面页脚显示 v0.3.0。
- License: MIT, see the LICENSE file in the project repository (https://github.com/Koha9/lossless-lens).
  许可证：MIT，详见项目仓库中的 LICENSE 文件。
