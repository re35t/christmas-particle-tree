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

约 7.6 秒的透视镜头从夜色中的广场上空出发，沿弧线下降，先拉远展现小镇全景，再推进至树的正面。粒子从底部旋起，双行题签逐字显现，树顶星点亮。右上角圆箭头可重播，点击或拖动场景、滚轮缩放可以提前进入交互。设备启用“减少动态效果”时默认直接展示完成画面，关闭自动旋转和飘雪。

挂饰沿用数据库里的 c 字段和原有颜色索引。0 至 4 分别对应鎏金红球、金星、翡翠铃铛、冰晶雪花和玫瑰爱心。旧留言和位置不需要迁移。

新一轮视觉评审见 docs/arrival。参考 [Three.js 动态粒子](https://threejs.org/examples/webgl_points_dynamic.html) 的逐点位移、[The Boat](https://www.awwwards.com/sites/the-boat) 的分层叙事和 [Codrops](https://tympanus.net/codrops/2019/01/17/interactive-particles-with-three-js/) 的时间驱动着色器。采用第三轮的生长前沿与重播时序。进一步在顶部减弱雪花、加深按钮底色，并在入场后跳过粒子生长计算。

## 个人树部署

个人树依赖云端。首页保留原公共树及本地模式。通过 `#/mine` 查找当前匿名身份的树，`#/create` 创建，`#/tree/<分享码>` 展示。任何拿到链接的人都可以读到全部心愿，请勿发布隐私内容。清除浏览器数据、丢失会话或切换设备后无法恢复管理权限。重置链接阻止后续读取，已打开页面中的内容和已复制的数据无法收回。

1. 启用 Supabase 匿名登录，按顺序执行未应用的迁移，包括 `202612250005_private_trees.sql`。保持 `private_trees` 在 Data API 暴露列表之外，不加入 Realtime。不要配置自动清除仍拥有个人树的匿名用户。为避免同源脚本读取会话，建议使用独立可信域名。
2. 在 Cloudflare Turnstile 注册站点，允许实际部署的主机名。将公开站点密钥写入本地环境与 GitHub Actions 变量 `VITE_TURNSTILE_SITE_KEY`。保留原来的 Supabase URL 与 publishable key。这里的验证码用于建树，若另行启用 Supabase Auth 自身的验证码，还需为匿名登录单独接入验证。
3. 在 Supabase Edge Functions Secrets 配置 `TURNSTILE_SECRET`、`TREE_HOSTNAME`（例如 re35t.github.io，不含协议和路径）、`TREE_IP_SALT`（随机长字符串）和 `TREE_PROXY_HOPS`。最后一项是 X-Forwarded-For 中从右往左数的可信客户端地址位置，从 1 起。先核实网关确实覆盖或追加真实地址，并根据实际受信代理层数设置。缺少配置时禁止建树。服务端使用平台提供的 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY。禁止将服务密钥放进 Vite 或提交到仓库。
4. 用 Supabase CLI 执行 `supabase functions deploy trees --project-ref <项目ID>`。保留 config.toml 对此函数的 JWT 设置，公开读允许无会话，函数通过 Auth 的 /user 验证传入的会话。先在测试环境用两个浏览器验证创建、只读分享及重置链接，再发布 Pages。部署前可用 `npm ci && npm test` 在 PGlite 中验证 SQL 隔离，运行 `npm run build -- --base=/christmas-particle-tree/` 检查构建。

所有个人树操作都请求 `POST /functions/v1/trees`，请求体为 `{op,token?,payload?,proof?}`。分享码只进请求体，禁止记录请求体和 Authorization。read 公开读取，mine 查询本人，create 校验 Turnstile，edit/rotate/delete 管理树，add/update/remove 管理心愿。服务端从会话提取身份，写请求必须匹配树主。每个身份一棵树，每树 200 个心愿，每分钟 30 次管理或心愿写入，每 IP 每小时 5 次建树。上限在迁移函数中配置，达到 800 棵时 PostgreSQL 输出容量警告，可在日志系统订阅 `Personal tree capacity`，1000 棵时暂停创建。物理表会增加备份和迁移开销，扩容前应压测。后续变更参考 `supabase/maintenance/upgrade.sql.example`。

可另用 Deno 执行 `deno test --node-modules-dir=none --allow-env tests/edge.ts`，模拟 Auth 与 Turnstile 测试网关。

### iPhone Safari 回归测试

安装 WebKit（`npx playwright install webkit`；Linux 如缺系统库可使用 `npx playwright install-deps webkit`），执行 `npm run test:mobile`。测试使用本地 Vite 和模拟后端，不会写入线上心愿；覆盖小屏、常规 iPhone 及横屏的返回导航、输入字号、排版和旧缓存异常。
