# Komari Liquid Glass · 实现说明与变更记录

基线：komari-web `cddf4cc`，komari `29d7b9e`，dinggao-ui `2e40511`。前端分支：`liquid-glass`。

## 不变的部分

- **后端零改动。** Go 代码、数据库、Agent 协议、JSON-RPC / REST 接口、鉴权（session cookie、2FA、OAuth/OIDC、API Key）都没有修改。
  唯一变化是按官方方式替换 `web/public/defaultTheme/dist.tar.zst` 与 `komari-theme.json`。
- **技术栈不变。** React 19 + TypeScript + Vite 6 + Radix Themes + Tailwind 4 + motion + Recharts + i18next。没有新增运行时依赖。
- **接口调用不变。** 所有数据仍来自原有的 Context（LiveDataContext 2s 轮询 `common:getNodesLatestStatus`、NodeListContext `common:getNodes`、PublicInfoContext `/api/public`、AccountContext `/api/me`），
  新页面只额外调用已有的 `public:queryMetrics`，参数取自后端定义（`metric_keys / entity_ids / start / end / max_points / aggregation / fill_empty`）。
- **没有删除任何文件或功能。** `git diff --name-status cddf4cc` 中没有 `D`。旧的 `NavBar` 组件保留在仓库中（已不挂载），其中的功能全部迁移到新导航。

## 原有功能对照

| 原功能 | 新位置 |
|---|---|
| 首页节点卡片 / 表格视图切换、分组筛选、`/` 搜索快捷键 | `ServerBoard`（首页与 /servers），表格视图仍是原 `NodeTable` |
| 离线节点位置、卡片 IP 标签、详情页服务器列表、背景图、内容宽度、自定义页脚（主题设置） | 全部保留并读取同样的 `theme_settings` 键 |
| 延迟迷你图、价格标签、节点提示信息、流量配额 | `ServerCard` 底部与展开区 |
| HTTPS 警告、实时连接失败警告 | 首页横幅（同样的条件） |
| 详情页实时负载图、历史图、Ping 图、DetailsGrid | 详情页“历史监控记录”（原 `LoadChart` 原样嵌入）与“更多信息”（原 `DetailsGrid`） |
| 外观（亮 / 暗 / 跟随系统）、主题色、语言、登出、进入后台 | 顶栏账户菜单 + 主题开关 |
| 管理后台全部页面 | 逻辑未改，仅通过 `styles/admin.css` 与 Radix 变量改外观 |
| 终端、插件页、安装向导、数据库迁移 / 恢复 | 路由与页面不变 |

## 新增内容

### 设计系统
`src/styles/design-tokens.css`、`liquid-glass.css`、`animations.css`、`admin.css`。详见 `DESIGN_SYSTEM.md`。

### 液态玻璃引擎（`src/components/glass/engine`）
- `renderer.ts`：单例离屏 WebGL2 渲染器。每个控件把自己的内容画进 2D 画布作为纹理，渲染器加上镜片后再绘回去。
  这样页面上有几十个玻璃控件也只占一个 WebGL 上下文（浏览器一般限制在 16 个左右）。
- `shaders.ts`：可参数化镜片着色器（SDF 圆角矩形 + smin 融球、凸透镜 rim 折射、中心放大、RGB 色散 1.12/1.00/0.88、双向 Fresnel、焦散、光学轮廓、偏移阴影），
  以及灵动岛的黑曜石融球着色器。光学常数取自 Dinggao 原作。rim 折射量按镜片短边封顶，避免小控件上文字被拉成彩虹。
- `physics.ts`：`dampFactor`、`springQuint`、`DampedFollower`（帧率无关的阻尼跟随）。
- `capability.ts`：WebGL2 检测、上下文丢失、减弱动态效果、低功耗、用户开关 → `useGlassMode()` 返回 `"webgl" | "css"`。
- `useGlassCanvas.ts`：DPR 适配、ResizeObserver、页面隐藏时暂停、按需渲染（静止即停）。

### Dinggao 12 个组件的取舍

| Dinggao | 用在哪 | 理由 |
|---|---|---|
| 01 Liquid Dock | 桌面侧边 Dock、移动端底部导航 | 主导航最适合镜片跟随 |
| 02 Specular Command | ⌘K 命令面板的边框光束 | 只在面板打开时运行 |
| 03 Segmented Capsule | 所有时间范围 / 指标 / 视图 / 状态切换 | 使用频率最高的控件 |
| 04 Damped Dial | 详情页 CPU / 内存 / 磁盘仪表 | 实时数值，阻尼避免 2s 刷新跳变 |
| 06 Dynamic Island | 顶栏连接状态 + 在线数，节点上下线提示 | 状态指示的天然载体 |
| 08 Vernier Scrubber | 历史页时间窗（1 小时 – 30 天） | 离散档位 + 磁吸 |
| 09 Fluid Toggle | 深色模式开关、首页显示设置 | 二元开关 |
| 12 Harmonic Wave | 首页“网络吞吐”卡片背景 | 振幅由真实吞吐驱动，屏幕外和减弱动态效果时暂停 |
| 05 Liquid Magnifier | 未使用 | 放大镜会遮挡监控数字，违背“数据区保持清晰” |
| 07 Dual Droplet | 未使用 | 纯装饰，没有对应的监控交互 |
| 10 Gyro Resonator | 未使用 | 依赖陀螺仪 / 持续动画，对监控无意义且耗电 |
| 11 Liquid Pill | 未单独使用 | 能力已被 03 分段胶囊与 09 开关覆盖，避免同一界面出现两种胶囊 |

### 页面
- **布局** `pages/_layout.tsx`：玻璃顶栏（Logo、站点名、页面标题 / 命令搜索或分段导航 / 灵动岛、通知中心、主题开关、账户）；≥1280px 显示侧边 Dock 与命令搜索，768–1279px 顶栏改为分段导航，<768px 紧凑顶栏 + 底部 Dock；路由切换淡入。
- **首页** `pages/Index.tsx`：6 张总览卡（在线、离线、平均 CPU、总内存、网络吞吐、累计运行时间）、舰队趋势图（实时 / 1h / 6h / 24h / 7d）、服务器面板（搜索、状态、分组、8 种排序、卡片 / 表格）。可在“显示”里隐藏总览或图表。
- **服务器** `pages/servers.tsx`：完整服务器面板。
- **详情** `pages/instance/*`：头部信息 + 实时资源（3 个仪表 + Swap/GPU）、网络、负载与运行时间、硬件、Agent 状态，然后是原有历史图表与 DetailsGrid。实时部分单独订阅数据，2s 刷新不会让图表重渲染。
- **历史记录** `pages/history.tsx`：最多 8 台服务器对比，CPU / 内存 / 磁盘 / 下行 / 上行 / 负载 / TCP 连接，窗口均值与峰值。
- **告警** `pages/alerts.tsx`：由实时数据在浏览器中派生（离线、CPU、内存、磁盘、流量配额、到期），并链接到后台通知设置。
  Komari 后端没有“告警事件”查询接口，所以这里明确标注为“基于实时数据”，不伪造历史告警。
- **管理后台 / 登录**：玻璃顶栏、半透明侧栏、白色圆角内容画布、玻璃登录卡片。只改样式，`AdminPanelBar.tsx` 中仅把 4 处内联背景色换成令牌，并加了 Logo。

### 数据真实性
- 实时趋势只从打开页面开始记录，图上有说明；更长时间范围来自服务端 `queryMetrics`，没有数据的时段断开而不是补 0。
- 总览数值全部由 `summarizeFleet()` 从实时数据计算。
- 访客看到的 IP 由后端脱敏；前端沿用原主题设置决定是否显示 IP 标签。

### 国际化
新增 `lg.*` 共 144 个键：`en`、`zh_CN`、`zh_TW` 已翻译；`ja_JP`、`id_ID` 回退到英文（i18next fallbackLng）。

### 其他
- `vite.config.ts` PWA 名称 / 主题色、`index.html` 首屏背景色与 theme-color 改为新配色。
- `komari-theme.json`：名称改为 “Komari Liquid Glass”，`short` 保持 `default`，所有主题配置项不变。
- 修复：`physics.ts` 注释里的 `*/` 提前结束注释；`erasableSyntaxOnly` 不允许参数属性；圆角半径为负时 `arcTo` 报错。

## 变更统计
59 个文件，+8507 / −615（相对 `cddf4cc`）。两个提交：
1. `feat: liquid glass design system, glass components, redesigned home/servers/detail/history/alerts`
2. `feat: admin/login glass styling, i18n, lens legibility, test fixes`
