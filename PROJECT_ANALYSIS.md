# Komari Liquid Glass · 项目分析（PROJECT_ANALYSIS）

> 分析基于实际源码，不基于 README 推测。
> 版本快照（2026-12-12）：
> - komari（后端）`29d7b9e`（Merge PR #724）
> - komari-web（前端）`cddf4cc`（Merge PR #102）
> - dinggao-ui `2e40511`
> - komari-agent `495f1fb`（仅用于端到端测试）

---

## 1. 当前技术架构

```
┌──────────── 浏览器 ─────────────┐        ┌──────────── komari (Go) ─────────────┐        ┌── komari-agent ──┐
│ komari-web (React 19 SPA)       │  HTTP  │ gin 路由 web/router/router.go         │  WS    │ Go agent          │
│  RPC2Client ── /api/rpc2 ───────┼──WS───▶│ JSON-RPC 2.0 分发 web/rpc/jsonrpc     │◀───────┤ /api/clients/v2/rpc│
│  REST: /api/login /api/me ...   │  POST  │ REST 兼容层 jsonRpc.Bind(...)         │  JSON  │ agent.report 等   │
│  xterm ── /api/admin/client/:uuid/terminal (WS) │ terminal / filemanager                │        │ 终端 / 文件 / 任务 │
└─────────────────────────────────┘        │ 数据库：gorm（SQLite 默认 / MySQL / PG）│        └──────────────────┘
                                           │ 时序：internal/metricstore            │
                                           │ 插件：pkg/jsruntime（JS 运行时）       │
                                           │ 主题：data/theme/<short>/dist + 内嵌默认主题 │
                                           └──────────────────────────────────────┘
```

### 1.1 后端（komari）
| 项 | 源码位置 | 结论 |
| --- | --- | --- |
| 框架 | `main.go` → `cmd/`，`web/router/router.go` | Go 1.25 + gin，cobra 命令行（`komari server`） |
| 默认主题嵌入 | `web/public/public.go`、`web/public/embedded.go` | `//go:embed defaultTheme/dist.tar.zst` 与 `defaultTheme/komari-theme.json`；启动时解压 tar.zst 提供静态文件，`index.html` 动态注入站点设置/语言 |
| 数据库 | `database/`（models、dbcore、accounts、records、tasks） | gorm；SQLite 需 CGO（`mattn/go-sqlite3`），官方构建 `CGO_ENABLED=1 -tags "nomsgpack sqlite_omit_load_extension"` |
| 时序指标 | `internal/metricstore`（24 个文件） | 统一指标键：`cpu.usage`、`memory.used`、`disk.used`、`net.in.rate`、`net.out.rate`、`load.average`、`traffic.up/down`、`ping.latency` 等，支持降采样、聚合（avg/p95/last/sum） |
| API 形态 | `web/rpc/jsonrpc/*.go` | 核心是 JSON-RPC 2.0 `/api/rpc2`（GET 升级 WS，POST 走 HTTP），REST 路由多为 `jsonRpc.Bind("xxx:method")` 的兼容壳 |
| 认证 | `web/api/Auth.go`、`web/api/public/login.go`、`web/api/AuthSensitive.go` | Cookie `session_token`；支持 2FA（TOTP + 恢复码）、OAuth/OIDC（`web/oauth/*`：GitHub、QQ、Generic）、API Key（带 scope）、敏感操作二次验证（`RequireSensitive2FA`） |
| 权限 | `pkg/rpc` scopes、`api.RequireRole / RequireScope` | 角色：Admin / Client / Guest；scope：`system.read/write`、`terminal.access` 等 |
| 访客脱敏 | `web/rpc/jsonrpc/common.go getNodes` | **后端**完成：非 admin 过滤 `Hidden` 节点；`SendIpAddrToGuest` 开启时 IPv4 → `a.*.*.*`、IPv6 → `x:*:*:*…`；关闭时不下发 IP。前端只显示收到的值 |
| Agent 通信 | `protocol/v2/jsonrpc.go`、`web/api/client/*`、`web/agent/*` | Agent 以 token 认证，连 WS `/api/clients/v2/rpc`（也可 POST 上报）；方法 `agent.report`、`agent.basicInfo`、`agent.pingResult`、`agent.taskResult`、`agent.terminal.request`、`agent.file`、`agent.startupConfig`、`agent.switchVersion` 等 |
| Web Terminal | `web/api/terminal/*`、路由 `/api/admin/client/:uuid/terminal` | 浏览器 WS ↔ 服务端 ↔ agent；支持会话恢复（`admin:listRecoverableTerminalSessions`）、文件管理（`admin:file*`） |
| 通知 | `utils/notifier`、`utils/messageSender/*`、`internal/notifications` | 渠道：Webhook、JavaScript 脚本、出站 HTTP 等；离线通知、到期提醒、流量提醒；`admin:listNotificationChannels`、`admin:*OfflineNotification` |
| 插件 | `internal/plugin`（25 个文件）+ `pkg/jsruntime` | JS 插件：可注入前端页面（`/plugin/:short/*`、`/admin/plugin-page`）、配置、日志、市场安装 |
| 主题 | `web/api/admin/theme*`、`web/public` | 主题包 = `komari-theme.json` + `dist/`；支持上传、市场、**托管配置**（`configuration.type=managed`，前端读 `publicInfo.theme_settings`） |

### 1.2 前端（komari-web）
| 项 | 结论（来自 `package.json` 与源码） |
| --- | --- |
| 框架 | React 19 + TypeScript 5.8 + Vite 6 |
| UI 库 | **Radix Themes 3**（`@radix-ui/themes`，几乎所有后台页面使用）+ 少量 shadcn 风格组件（`src/components/ui`） |
| 样式 | Tailwind CSS 4（`@tailwindcss/vite`）+ `src/global.css`（1023 行：间距档位 `--space-*`、`km-*` 语义类、阴影） |
| 动效 | `motion`（Framer Motion 12），统一动效系统 `src/lib/motion.ts`（surface/content/control/feedback/overlay 五类性格、弹簧参数），`MotionProvider` 支持 reduced motion |
| 图表 | Recharts 2 |
| 国际化 | i18next（`src/i18n/locales`，5 种语言） |
| 终端 | xterm 6 + Monaco 编辑器（文件编辑） |
| PWA | vite-plugin-pwa（只预缓存入口 chunk） |
| 路由 | react-router 7，`src/routes.ts`，全部懒加载，带「导航期等数据」的 `RouteGate` |

---

## 2. 前端目录结构（关键部分）

```
src/
├── main.tsx                  # 根：Theme(Radix) / RPC2Provider / PublicInfoProvider / NodeListProvider
├── routes.ts                 # 路由表（公开页 / 安装 / 数据库迁移 / 登录 / admin/* / terminal / manage）
├── global.css                # Tailwind + Radix 变量 + km-* 语义类
├── contexts/
│   ├── RPC2Context.tsx        # JSON-RPC 2.0 客户端（WS 优先，HTTP 回退）
│   ├── LiveDataContext.tsx    # 每 2s 轮询 common:getNodesLatestStatus，拆成 meta/data 两层减少重渲染
│   ├── NodeListContext.tsx    # common:getNodes（节点基础信息）
│   ├── PublicInfoContext.tsx  # /api/public（站点设置 + 主题托管配置）
│   ├── AccountContext.tsx     # /api/me
│   └── …                      # NodeDetails / PingTask / Notification / AdminNavigation
├── components/
│   ├── NavBar.tsx / Footer.tsx
│   ├── NodeDisplay.tsx        # 首页节点区：搜索、分组、网格/表格切换
│   ├── Node.tsx / NodeTable.tsx
│   ├── DetailsGrid.tsx        # 详情页信息格
│   ├── admin/AdminPanelBar.tsx# 后台框架（顶栏 + 侧栏 + 内容区 + 新手引导）
│   ├── motion/*               # AnimatedNumber、Collapse、AutoHeight、Reveal
│   └── ui/*
├── pages/
│   ├── Index.tsx              # 首页（状态卡 + NodeDisplay）
│   ├── _layout.tsx            # 公开页布局（LiveDataProvider + NavBar + Footer）
│   ├── instance/              # 详情页：DetailsGrid + LoadChart（可拖拽排序的指标卡、时间范围、自定义区间）
│   ├── admin/                 # 后台全部页面（20+）
│   ├── terminal/              # Web Terminal（41 个文件）
│   └── install / database_migration / database_recovery / manage / plugin_page
└── routeQueries/ lib/ utils/ types/
```

---

## 3. API 对接方式（前端实际调用）

| 用途 | 调用 | 说明 |
| --- | --- | --- |
| 节点列表 | RPC `common:getNodes` | `{ [uuid]: Client }`，含 os/arch/cpu/内存/磁盘总量、region、group、tags、价格、到期、流量限制、（脱敏后）ipv4/ipv6 |
| 实时状态 | RPC `common:getNodesLatestStatus`（2s 轮询） | `{ [uuid]: { online, cpu, ram, swap, disk, load, load5, load15, net_in, net_out, net_total_*, connections, uptime, process, gpu, time } }` |
| 历史指标 | RPC `public:queryMetrics` | 参数 `metric_keys / entity_id(s) / start,end | hours / max_points / aggregation(_by_metric) / fill_empty` |
| 最近记录 | `GET /api/recent/:uuid` | 详情页实时曲线的初值 |
| 延迟 | `public:getPublicPingTasks`、`public:getPingMetricStats` | |
| 站点设置 | `GET /api/public` | 含 `theme_settings`（托管主题配置） |
| 登录 | `POST /api/login`（含 2FA code）、`/api/oauth` | 成功后写 `session_token` Cookie |
| 当前用户 | `GET /api/me` | `logged_in`、用户名等 |
| 后台 | `/api/admin/*` REST + `admin:*` RPC | 见 `src/lib/api.ts`、`src/routeQueries/*` |

> **约束**：本次改造不新增、不修改任何后端接口与参数，所有新界面只消费以上已有接口。

---

## 4. 可复用的既有组件 / 逻辑（必须保留）

- `RPC2Context` / `LiveDataContext` / `NodeListContext` / `PublicInfoContext` / `AccountContext`：数据层原样保留，新 UI 只订阅。
- `LiveDataContext` 的「数值没变就复用旧对象」策略 → 天然防闪烁，新卡片继续用 `React.memo` 依赖它。
- `utils/unitHelper`（formatBytes/formatSpeed）、`utils/nodeOrder`（离线节点位置）、`utils/regionHelper`（地区搜索）、`utils/trafficQuota`（流量配额）、`utils/osImageHelper`（系统图标）。
- `components/Flag`、`DetailsGrid`、`NodeTable`、`pages/instance/LoadChart`（指标目录、拖拽排序、自定义区间——功能完整，保留并重新上皮）。
- `components/motion/*`（AnimatedNumber 等）与 `lib/motion.ts` 的弹簧参数。
- 后台全部页面、终端、安装、迁移、恢复页：**逻辑不动**，通过设计令牌重新上皮。

## 5. 需要重构的页面

| 页面 | 处理方式 |
| --- | --- |
| 公开布局 `_layout` + `NavBar` | 重写为 Liquid Glass 悬浮导航（品牌 / 中间导航 / 状态·通知·主题·头像），移动端底部 Glass Dock |
| 首页 `Index` | 重写为监控总览：总体指标、舰队趋势图、服务器卡片（搜索/筛选/排序/展开），保留原表格视图 |
| 详情页 `instance` | 重排为分区布局：概要 + 仪表 + 资源 + 网络 + 硬件 + Agent 状态 + 历史（LoadChart） |
| 新增 `/history` | 历史记录：多节点 × 指标 × 时间窗（`public:queryMetrics`） |
| 新增 `/alerts` | 告警中心：基于真实实时数据派生（离线、高负载、到期、流量超额），链接到后台通知配置 |
| 登录 `admin/login` | 视觉重做，2FA / OAuth / 禁用密码登录等逻辑不变 |
| 后台框架 `AdminPanelBar` | 玻璃顶栏、玻璃侧栏、Apple 风格选中态；菜单结构与新手引导不变 |
| 其余后台页面 | 通过 Radix Themes 变量覆盖 + 设计令牌统一外观，不改业务代码 |

## 6. 预期修改文件

新增：
- `src/styles/design-tokens.css`、`src/styles/liquid-glass.css`、`src/styles/animations.css`
- `src/components/glass/engine/*`（共享 WebGL2 渲染器、着色器、物理/阻尼工具、能力检测）
- `src/components/glass/*`（GlassPanel、GlassButton、GlassToggle、GlassSegmentedControl、GlassDock、GlassCommandBar、GlassIsland、GlassDial、VernierScrubber、HarmonicWave）
- `src/components/dashboard/*`（OverviewCards、ServerCard、ServerGrid、FleetChart、MetricChart）
- `src/components/layout/*`（AppHeader、AppNavigation、MobileDock）
- `src/pages/history.tsx`、`src/pages/alerts.tsx`

修改：
- `src/main.tsx`（引入样式、默认强调色）、`src/routes.ts`（新增两个公开路由）
- `src/pages/_layout.tsx`、`src/pages/Index.tsx`、`src/pages/instance/index.tsx`、`src/pages/admin/login.tsx`
- `src/components/admin/AdminPanelBar.tsx`（仅外观类名）
- `vite.config.ts`（PWA 名称/主题色）、`komari-theme.json`（主题元数据）
- `src/i18n/locales/*`（新增文案键）

后端：**不修改任何 Go 代码**，只替换 `web/public/defaultTheme/` 的嵌入产物。

---

## 7. Dinggao UI 源码分析（12 个 MIT 组件）

所有组件为单文件 HTML，结构一致：

1. **背景层**：Canvas 2D 绘制场景（轨道、文字、图标、光晕），作为纹理上传 WebGL2。
2. **镜片层**：全屏三角形 + 片元着色器（`#version 300 es`），对胶囊/圆角矩形 SDF 做：
   - `sdRoundedBox` 求距离，`gradCapsule` 求边缘法线；
   - `edgeT = clamp(1 + d / bezelW)`，边缘折射 `-grad * pow(edgeT, ~2.05) * 25~26px`，中心放大 `-p * 0.075~0.155`；
   - **RGB 色散 1.12 / 1.00 / 0.88**（三通道分别按不同位移采样）；
   - 顶部穹顶高光（`topSheen`）、底部冷蓝焦散（`#38BDF8`）、**双向 Fresnel 边缘光**（dirA 左上亮白，dirB 右下冷蓝）、轮廓描边；
   - 偏移投影 + 接触阴影，随速度（`u_vel`）变大。
3. **物理**：帧率无关指数阻尼 `dampFactor(k, dt) = 1 - exp(-k·min(dt, 0.05))`；位置 `lerp(cur, target, damp(13.5~16))`；速度驱动形变（Toggle 横向拉伸 +24%、纵向 -4%；Dock +22% / -7%）；`springQuint`（smootherstep + 正弦过冲 0.055~0.08）用于状态间过渡。
4. **交互**：`pointerenter/move/leave` → `interactBlend` 平滑混合自动演示与手动目标。
5. **Metaball**（06 灵动岛、07 双液滴、11 操作胶囊）：`smin(a,b,k) = min(a,b) - h²·k/4` 融合两个 SDF。
6. **Canvas 2D 专属**：02 指令栏（沿圆角矩形周长的高光光束 + 34 段拖尾 + 点阵）、04 阻尼旋钮（270°、60 刻度）、08 游标尺（磁吸刻度、等宽读数）、10 陀螺仪（三环透视投影、深度排序）、12 微点波场（3D 透视点阵 + 谐波涟漪）。

### 7.1 移植到 Komari 的关键决策
| 问题 | 决策 |
| --- | --- |
| 原组件是自动演示循环 | 去掉自动循环，改为**状态驱动**：只在目标变化或指针交互时启动 RAF，静止后自动停帧（后台页面无持续动画） |
| WebGL 上下文数量上限（浏览器约 16 个） | 建立**单例共享 WebGL2 渲染器**：一个离屏 WebGL2 上下文按需渲染各实例的镜片，再 `drawImage` 到各组件自己的 2D 画布。服务器卡片等大量重复元素不使用 WebGL |
| WebGL 无法采样真实 DOM 背景 | 与原作一致：组件内容（轨道、标签、图标）由 Canvas 2D 绘制成纹理再折射；大面积面板（导航栏、卡片、弹窗）使用 CSS 材质（`backdrop-filter` + 多层高光描边 + 环境阴影），保证文字清晰 |
| 可访问性 | Canvas 只负责视觉，真实 `<button role="tab"/switch>` 叠在上方承担键盘、焦点与读屏 |
| 降级 | 无 WebGL2 / `prefers-reduced-motion` / 低功耗移动端 → 自动切换 CSS 实现（同样的几何与配色，无折射） |
| 颜色 | Dinggao 冷蓝 `#38BDF8→#2563EB` 映射到 Apple 蓝 `#007AFF`，单色 + 冷蓝克制使用 |

### 7.2 场景映射（不为凑数强塞）
| Dinggao 组件 | 用在 Komari 何处 | 理由 |
| --- | --- | --- |
| 01 Floating Dock | 移动端底部导航 / 桌面左侧浮动快捷导航 | 高频导航，镜片跟随指针 |
| 02 Specular Command Bar | 顶部 ⌘K 命令搜索（搜服务器、跳转后台页面） | 搜索入口是全局焦点 |
| 03 Segmented Capsule | 时间范围切换、服务器在线筛选 | 分段控件 |
| 04 Damped Dial | 详情页 CPU/内存/磁盘仪表（只读、阻尼指针），支持可调模式 | 仪表最适合呈现单值 |
| 06 Dynamic Island | 实时连接状态 + 上下线事件通知 | 后台任务/实时通知 |
| 08 Vernier Scrubber | 历史记录页时间窗选择 | 历史时间轴 |
| 09 Fluid Toggle | 主题切换、首页状态卡显隐、后台设置开关 | 开关 |
| 12 Harmonic Wave | 首页网络吞吐卡（振幅由真实总吞吐驱动） | 可选网络活动展示 |
| 05 / 07 / 10 / 11 | 05 磁镜、07 双液滴：登录页品牌区少量使用；10 / 11：不在监控主流程使用（理由见 IMPLEMENTATION.md） | 可读性与效率优先 |

---

## 8. 风险与兼容性

1. **主题系统兼容**：新前端仍是一个标准 Komari 主题包（`komari-theme.json` + `dist/`），也作为默认主题嵌入后端；托管配置键保持不变，新增键只追加。
2. **插件页面**：`/plugin/:short/*`、`/admin/plugin-page` 路由与 iframe 机制不变。
3. **Radix 变量覆盖**：只覆盖颜色/圆角/字体等设计令牌，不改组件结构，避免后台页面回归；需逐页肉眼检查对比度。
4. **backdrop-filter 性能**：移动端与低端设备降低模糊半径；大面积数据区不用透明材质。
5. **WebGL2 可用性**：Safari 15+ 支持；不支持时走 CSS。上下文丢失（`webglcontextlost`）时切回 CSS。
6. **实时刷新闪烁**：沿用 LiveDataContext 的对象复用 + memo；数字使用 `tabular-nums` + 补间；图表禁用每次刷新的入场动画。
7. **数据真实性**：所有数值来自上述接口；无数据时显示「—」或骨架，不填充演示数据。
8. **构建**：后端需 CGO（SQLite）；前端产物需 `tar + zstd -19` 打包到 `web/public/defaultTheme/dist.tar.zst`。
9. **SPA 路由新增**：`/history`、`/alerts` 由后端的 SPA fallback 返回 index.html（`web/public/public.go` 对未知路径回退 index），需实测。
