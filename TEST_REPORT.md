# Komari Liquid Glass · 测试报告

测试日期：2026-12-12。环境：Linux 容器，Node 22.23 / npm 10.9，Go 1.24.7（自动使用 go.mod 要求的工具链），Google Chrome（Playwright 1.63 驱动，SwiftShader 提供 WebGL2）。

## 1. 构建

| 项目 | 命令 | 结果 |
|---|---|---|
| 依赖安装 | `npm ci` | 通过 |
| 类型检查 | `tsc -b` | 通过，0 错误 |
| Lint | `npm run lint` | 0 错误（24 条警告，均为原仓库已有文件的 react-refresh 提示） |
| 前端构建 | `npm run build` | 通过（约 31 秒，PWA 正常生成） |
| 主题打包 | `tar` + `zstd -19` → `web/public/defaultTheme/dist.tar.zst` | 通过，2.3 MB |
| 后端构建 | `CGO_ENABLED=1 go build -trimpath -tags "nomsgpack sqlite_omit_load_extension"` | 通过，28 MB |
| 后端构建（对照） | `CGO_ENABLED=0` | 失败，原版同样失败（sqlitetune 依赖 cgo），不是本次改动引入 |

## 2. 端到端（真实后端 + 真实 Agent，无模拟数据）

1. 用新二进制启动 `komari server`，空数据库，进入首次安装向导。
2. 通过 `/api/install/complete` 完成安装（管理员、站点名、SQLite 指标库）。
3. `/api/login` 登录成功，拿到 `session_token`。
4. 用 `admin:addClient` 创建两台服务器：`tokyo-edge-01`、`frankfurt-db-02`。
5. 从官方 komari-agent 源码编译 Agent，用第一台的 token 连接（`-i 1`，v2 WebSocket 协议）。第二台不接 Agent，用来验证离线状态。
6. `common:getNodesLatestStatus` 返回真实 CPU、内存、磁盘、负载、流量、进程和连接数。

| 检查项 | 结果 |
|---|---|
| 首页总览卡片（在线 1 / 离线 1 / CPU / 内存 / 网络 / 运行时间）与实时数据一致 | 通过 |
| 实时刷新（2s）数值和趋势图更新，没有闪烁 | 通过 |
| 1h 历史趋势（`public:queryMetrics`）返回服务端数据并绘图 | 通过 |
| 服务器卡片：在线绿点 / 离线红点、OS、资源条、速率、运行时间、展开详情 | 通过 |
| 搜索 “frank” 后只剩 1 张卡片 | 通过 |
| 指标分段控件切换，`aria-selected` 正确 | 通过 |
| 详情页：3 个仪表、网络、负载、硬件、Agent 状态、原有历史图表与 DetailsGrid | 通过 |
| 历史记录页：多服务器对比曲线、窗口均值与峰值 | 通过 |
| 告警页：离线的 frankfurt-db-02 显示为“严重” | 通过 |
| 通知中心与 Dock 角标显示 1 条严重告警 | 通过 |
| Ctrl+K 打开命令面板，输入 “tokyo”，回车跳转到对应详情页 | 通过 |
| 主题开关切换深色模式（`html.dark`） | 通过 |
| 直接访问 `/servers`、`/history`、`/alerts`（SPA 回退）返回 200 并正常渲染 | 通过 |
| 登录页 UI 登录 → 进入后台 | 通过 |
| 后台：仪表板、服务器、站点设置、离线通知、主题管理、插件、延迟监测、日志 | 均可打开，功能未改；首次登录弹出的原有法律声明照常显示 |
| 页面 JS 错误（7 组场景、23 个页面 + 交互测试） | 0 |
| 空闲时 rAF 帧率 | 60 fps |

## 3. 响应式与降级

| 场景 | 视口 | 结果 |
|---|---|---|
| 桌面浅色 | 1440×900 | 侧边 Dock + 顶栏命令搜索 |
| 桌面深色 | 1440×900 | 深色配色 #050608 / #111216 正确 |
| 平板 | 1024×1366 | 顶栏切换为分段导航，没有侧栏 |
| 手机 | 390×844 | 紧凑顶栏 + 底部 Dock，卡片两列 |
| 手机后台（深色） | 390×844 | 后台侧栏可收起，内容正常 |
| 禁用 WebGL（拦截 `getContext('webgl2')`） | 1440×900 | 所有玻璃控件自动换成 CSS 版本，布局和交互不变，无报错 |

## 4. 测试中发现并已修复的问题

1. `physics.ts` 注释里出现 `*/`，提前结束注释，导致编译失败。
2. TS `erasableSyntaxOnly` 不允许构造函数参数属性，已改为显式字段。
3. 资源条宽度为 0 时圆角半径变负，`arcTo` 抛错。已在 `drawRoundedRect` 中夹紧。
4. 命令面板打开动画的首帧尺寸为 0，`createRadialGradient` 收到 NaN。已跳过无效帧。
5. 小控件上的镜片 rim 折射过强，文字和图标被拉成彩虹，难以辨认。已按镜片短边封顶折射量，色散只作用于边缘，并调低分段控件和 Dock 的参数。
6. 无 GPU 时 Agent 上报 `"None"`，原样显示不美观，已隐藏。
7. GeoIP 不可用时总览显示“0 个地区”，已改为只显示总台数。

## 5. 未覆盖 / 限制

- 测试环境无法访问 ipinfo.io，所以没有验证地区旗帜（这是后端 GeoIP 行为，与前端改动无关）。
- 未在真实 iOS / Android 设备和 Safari 上测试。WebGL 使用的是 SwiftShader 软件渲染，真实 GPU 上的性能应更好。
- 没有测试 OAuth / 2FA 登录流程（逻辑代码未改动）。
- 只运行了一个 Agent，未测试大规模节点（几百台）下的渲染性能。卡片列表沿用原有渲染方式，没有做虚拟滚动。

截图位于交付目录的 `screenshots/`。
