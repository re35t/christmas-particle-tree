# christmas-particle-tree
Interactive 3D particle Christmas tree with draggable ornaments and wishes.

## 星愿圣诞树

使用 React、React Three Fiber、Three.js 和 Vite。建议使用 Node.js 22.12+ 和支持 WebGL 2 的浏览器。

- `npm ci` 安装依赖
- `npm run dev` 启动开发服务
- `npm run build` 生成 dist 目录，`npm run preview` 预览构建

拖动背景旋转，滚轮或双指缩放。点击底栏彩球或拖到树上即可写下心愿。点击已有挂饰可查看、编辑或移除祝福，拖动可以重新摆放。心愿保存在本浏览器当前站点的 localStorage，清除站点数据会恢复默认挂饰。

视觉与交互参考 [Galaxy Christmas Tree](https://github.com/zwxll/galaxy-christmas-tree) 和 [Elevate North](https://elevatenorth.studio/christmas-tree/)。
