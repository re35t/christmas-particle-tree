# 雪夜广场

开场使用 Blender 灯柱和链栏，镜头向圣诞树靠近。远景为生成的写实风格静帧，街区没有独立几何。截图使用本地示例挂饰。

![开场](opening.png)

动画结束后移除前景模型，保留雪镇背景、飘雪和交互式粒子树。系统开启减少动态效果时直接进入这个场景。

![桌面](tree.png)

<img src="mobile.png" alt="手机端" width="320">

## 复现

在仓库根目录执行 `npm ci` 和 `npm run dev`。使用 Blender 4.3 打开 `art/Quay.blend`。如需按脚本重新生成模型和源文件，运行 `blender -b -P art/quay.py`，会覆盖手工修改。
