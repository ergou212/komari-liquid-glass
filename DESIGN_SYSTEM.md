# Komari Liquid Glass · 设计系统

所有视觉值集中在 `src/styles/design-tokens.css`（`--lg-*` 变量），组件不写死颜色、圆角、字号和时长。
Radix Themes 的变量（`--radius-*`、`--color-background`、`--color-panel`、`--shadow-*`、蓝色强调色阶）被映射到这些令牌，
所以没有逐个改写的管理后台页面也自动换成同一套外观。

## 1. 颜色

| 用途 | 浅色 | 深色 | 变量 |
|---|---|---|---|
| 页面背景 | `#F5F5F7` | `#050608` | `--lg-bg` |
| 内容 / 卡片 | `#FFFFFF` | `#111216` | `--lg-bg-elevated` |
| 主文字 | `#1D1D1F` | `#F5F5F7` | `--lg-text-1` |
| 次文字 | `#86868B` | `#98989D` | `--lg-text-2` |
| 分隔线 | `rgba(0,0,0,.06)` | `rgba(255,255,255,.08)` | `--lg-separator` |
| 系统蓝 | `#007AFF` | `#0A84FF` | `--lg-blue` |
| 正常 | `#30D158` | `#30D158` | `--lg-green` |
| 警告 | `#FF9F0A` | `#FF9F0A` | `--lg-orange` |
| 错误 | `#FF453A` | `#FF453A` | `--lg-red` |

另有 `--lg-fill / -2 / -3`（系统填充色）、`--lg-chart-1…6`（图表色）、`--lg-*-ink`（在浅色底上保证对比度的文字色）。
深色模式由 `<html class="dark">` 切换，与原 Komari 的外观设置（亮 / 暗 / 跟随系统）完全兼容。
默认强调色从 `iris` 改为 `blue`（Apple 系统蓝），用户仍可在外观菜单中换色。

## 2. 字体

- 正文：`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "PingFang SC", "Microsoft YaHei", sans-serif`（`--lg-font-sans`）
- 标题：`"SF Pro Display"` 优先（`--lg-font-display`）
- 数字 / 代码：`"SF Mono", ui-monospace, "JetBrains Mono", Menlo`（`--lg-font-mono`）
- 所有监控数值使用 `.lg-num`（`font-variant-numeric: tabular-nums`），刷新时数字宽度不跳动。
- 字号采用 Apple 文字层级：caption2 11 / caption 12 / footnote 13 / subhead 15 / body 17 / title3 20 / title2 22 / title1 28 / large 34 / hero 44。

## 3. 圆角

| 元素 | 值 | 变量 |
|---|---|---|
| 小型控件（输入框、分段项、开关） | 10px | `--lg-radius-control` |
| 按钮 | 12px | `--lg-radius-button` |
| 数据卡片 | 18px | `--lg-radius-card` |
| 大型弹窗 | 24px | `--lg-radius-dialog` |
| 浮动玻璃面板（导航、Dock、命令面板） | 24px | `--lg-radius-float` |

## 4. 间距

4pt 网格：`--lg-space-1 … --lg-space-12`（4, 8, 12, 16, 20, 24, 32, 40, 48）。卡片内边距 16–18px，卡片间距 16–20px，移动端收紧到 12–14px。

## 5. 动效

- 缓动：`--lg-ease-standard`、`--lg-ease-out`（cubic-bezier(.16,1,.3,1)）、`--lg-ease-spring`（轻微回弹，近似 springQuint）。
- 时长：`--lg-dur-fast` 120ms / `--lg-dur-base` 180ms / `--lg-dur-slow` 320ms。
- Canvas 组件用指数阻尼 `1 - exp(-k·dt)`（与 Dinggao 原作同一公式），帧率无关。
- 只动画 `transform` 与 `opacity`；数据刷新不播放入场动画（Recharts `isAnimationActive=false`）。
- `prefers-reduced-motion: reduce` 时：关闭 WebGL 镜片、谐波点阵与脉冲，CSS 过渡缩短为 0。

## 6. 材质：什么地方用玻璃

| 用玻璃 | 不用玻璃（保持清晰） |
|---|---|
| 顶部导航、侧边 / 底部 Dock、灵动岛 | 数值、图表、表格 |
| 下拉菜单、弹出框、命令面板、Toast | 服务器卡片主体 |
| 分段控件、开关、工具栏 | 管理后台的表单与列表内容 |
| 登录卡片、管理后台顶栏与侧栏 | 日志、终端、代码编辑器 |

两级实现：

1. **WebGL2 镜片**（`components/glass/engine`）：小面积交互控件，真正的折射、RGB 色散、Fresnel 边缘、焦散。
   全站共用一个离屏 WebGL2 上下文按需渲染，结果绘回各组件自己的 2D canvas，静止后停止渲染。
2. **CSS 玻璃**（`.lg-glass`，`styles/liquid-glass.css`）：大面积面板。`backdrop-filter: blur(24px) saturate(180%)` + 着色层 + 顶部高光 + 渐变边缘 + 内阴影色散 + 环境阴影。

降级：浏览器不支持 WebGL2、上下文丢失、开启减弱动态效果、低功耗设备、或用户在账户菜单关闭“液态玻璃光学效果”时，
所有 WebGL 控件自动换成等价的 CSS 版本（同样的 DOM、同样的键盘操作）。不支持 `backdrop-filter` 时 `.lg-glass` 退化为不透明面板。

## 7. 组件清单

| 组件 | 文件 | 说明 |
|---|---|---|
| `GlassSegmentedControl` | `components/glass/GlassSegmentedControl.tsx` | 胶囊分段控件，镜片随选中项弹簧移动，`role=tablist`，方向键可用 |
| `GlassToggle` | `GlassToggle.tsx` | 液态开关，`role=switch` |
| `GlassDock` | `GlassDock.tsx` | 侧边（竖）/ 底部（横）导航，镜片跟随指针 |
| `GlassIsland` | `GlassIsland.tsx` | 灵动岛：连接状态 + 在线数，节点上下线时展开提示 |
| `GlassCommandBar` | `GlassCommandBar.tsx` | ⌘K / Ctrl+K 命令面板，搜索服务器、页面和后台入口 |
| `SpecularFrame` | `SpecularFrame.tsx` | 沿圆角矩形运行的高光光束（命令面板边框） |
| `PrecisionDial` | `PrecisionDial.tsx` | 270° 阻尼仪表（详情页 CPU / 内存 / 磁盘），只读时 `role=meter` |
| `VernierScrubber` | `VernierScrubber.tsx` | 磁吸游标尺（历史页时间窗） |
| `HarmonicWave` | `HarmonicWave.tsx` | 点阵谐波，振幅随真实网络吞吐变化 |
| `.lg-card / .lg-btn / .lg-dot / .lg-meter / .lg-input` | `styles/liquid-glass.css` | 基础样式原语 |
| `MonitoringChart` | `components/dashboard/MonitoringChart.tsx` | Apple 健康风格面积图 |

## 8. 状态色约定

- 在线：绿色圆点（`.lg-dot[data-status=online]`），离线：红色圆点，警告：橙色。
- 资源条 `meterTone()`：< 75% 蓝，75–90% 橙，≥ 90% 红。
- 告警阈值见 `hooks/useFleet.ts` 的 `ALERT_THRESHOLDS`。
