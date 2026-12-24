# christmas-particle-tree
Interactive 3D particle Christmas tree with draggable ornaments and wishes.

## 星愿圣诞树

使用 React、React Three Fiber、Three.js 和 Vite。建议使用 Node.js 22.12+ 和支持 WebGL 2 的浏览器。

- `npm ci` 安装依赖
- `npm run dev` 启动开发服务
- `npm run build` 生成 dist 目录，`npm run preview` 预览构建

拖动背景旋转，滚轮或双指缩放。点击底栏挂饰或将它拖到树上即可写下心愿。预置挂饰只可查看。自己挂上的心愿仍能编辑文字或移除，但位置与款式在挂上时就已固定。挂饰随树体旋转，始终留在原来的枝位。

视觉与交互参考 [Galaxy Christmas Tree](https://github.com/zwxll/galaxy-christmas-tree) 和 [Elevate North](https://elevatenorth.studio/christmas-tree/)。

## Silent Night · 云端心愿

未配置时仍使用本机模式。旧留言和示例装饰始终保存在当前浏览器，不自动公开。云端模式下，新写的心愿向所有访客公开。只展示最新 200 条，早期记录仍留在数据库。匿名身份依赖本浏览器会话，清除站点数据或换设备会失去修改权限。正式对外开放前应评估验证码、限流和内容审核。

1. 在目标 Supabase 项目启用 Anonymous Sign-Ins。
2. 按文件名顺序执行 `supabase/migrations/` 中尚未应用的迁移。第一份创建表、RLS 和 Realtime 发布，第二份撤销坐标及款式字段的更新权限。
3. 将 .env.example 复制为 .env.local，填入对应项目的 sb_publishable_ 开头的公开密钥。切勿向 Vite 提供服务端密钥。重启开发服务或重新构建。
4. 在两个独立浏览器会话打开同一应用。在 A 新建留言，确认 B 无需刷新即可阅读。B 不能改动 A 的挂饰。A 编辑留言或删除之后，B 应同步变化。断网写入应提示失败。

## 艺术方向与验证

[Three.js sprites](https://threejs.org/examples/webgl_points_sprites.html) 的加色叠绘适合小范围星光。[Particle Love](https://www.awwwards.com/sites/particle-love) 启发了以粒子为主角的取景。[Codrops](https://tympanus.net/codrops/2019/01/17/interactive-particles-with-three-js/) 提供了把连续粒子运动交给着色器的思路。

三轮独立评审见 docs/reviews。第一轮试验紫金色和分层枝条，第二轮引入山谷剪影，第三轮在树后压暗天光。最终保留第三轮的物体层次，缩小次要光点的绘制范围，限制像素比，并加强新挂饰定位。帧间隔来自 Chromium SwiftShader 截图期间的 requestAnimationFrame 样本，不能代表真机表现。

GitHub Pages 构建从仓库 Actions 变量 VITE_SUPABASE_PUBLISHABLE_KEY 读取公开密钥。留空时使用本机模式。

## 星光入场

约 8.4 秒的透视镜头从夜色中的广场上空出发，沿弧线下降，先拉远展现小镇全景，再推进至树的正面。粒子从底部旋起，双行题签逐字显现，树顶星点亮。右上角圆箭头可重播，点击或拖动场景、滚轮缩放可以提前进入交互。设备启用“减少动态效果”时默认直接展示完成画面，关闭自动旋转和飘雪。

挂饰沿用数据库里的 c 字段和原有颜色索引。0 至 4 分别对应鎏金红球、金星、翡翠铃铛、冰晶雪花和玫瑰爱心。旧留言和位置不需要迁移。

新一轮视觉评审见 docs/arrival。参考 [Three.js 动态粒子](https://threejs.org/examples/webgl_points_dynamic.html) 的逐点位移、[The Boat](https://www.awwwards.com/sites/the-boat) 的分层叙事和 [Codrops](https://tympanus.net/codrops/2019/01/17/interactive-particles-with-three-js/) 的时间驱动着色器。采用第三轮的生长前沿与重播时序。进一步在顶部减弱雪花、加深按钮底色，并在入场后跳过粒子生长计算。

## 暗夜小镇

- 俯视段、下降和推近分别使用五次缓动曲线，拉远与推近在时间上相交。朝向相对广场缓慢改变，镜头始终对准树的中心。
- Village.jsx 将屋顶、木梁、窗框、针叶林和钟楼等静态模型合并成实体与发光窗两组几何体。地面纹理采用固定种子生成，让重播时街巷布局保持稳定。
- Lens.jsx 单独渲染小镇的颜色和深度，以圣诞树到相机的距离对焦。镜头停止后复用已虚化的背景，雪、树身粒子和挂饰继续独立更新。光圈随视角改变，近景窗灯和远处屋顶逐渐化开。
- 暗色模式下仅保留微弱环境光。操作栏在鼠标悬停或键盘聚焦时提亮，留言弹窗保持正常亮度。
