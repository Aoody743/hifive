# 05 · Liquid Glass UI 设计规范 — HFI AI Platform

本规范严格遵循 `bilalgursen/liquid-glass` 的原生设计哲学与工程约束（参考 [SKILL.md](../liquid-glass/skills/liquid-glass/SKILL.md) 与 [layout.md](../liquid-glass/skills/liquid-glass/references/layout.md)），确保 **HFI AI Platform** 在浅色与深色模式下既具备苹果级物理光学玻璃触感，又能在复杂业务表格与多端场景下保持 60fps 流畅度与极高信息可读性。

---

## 1. 核心设计原则：“控件玻璃化，面板纯色化”

1. **玻璃属于控件与焦点，面板属于纯色背景**：
   - **玻璃材质只用在**：按钮（`GlassButton` / `GlassActionButton`）、工具栏（`GlassButtonGroup`）、分段切换（`GlassTabs`）、开关/滑块/复选框（`Switch` / `RangeSlider` / `Checkbox`）、输入与搜索（`GlassInput` / `GlassSearch`）、浮层与弹窗（`GlassSelect` / `GlassDropdownMenu` / `GlassPopover` / `GlassMenu` / `GlassDialog`）、全局通知（`GlassToaster`）、以及少量置于彩色/网格背景上的焦点 `GlassCard`。
   - **普通纯色/微边框容器用在**：左侧导航栏、顶部栏框架、数据表格（TanStack Table）、统计图表区（Recharts）、日志详情抽屉、表单结构外框。**严禁用 `GlassCard` 包裹整个页面、侧边栏或长列表**。
2. **克制与清晰度优先**：
   - 主舞台使用安静的中性背景（`--stage` / `--background`）；色彩仅出现在状态标签、数据图表、主 CTA（`material="tinted"`）以及少数需要折射的局部衬底上。
   - **禁止使用 `backdrop-filter` 手搓假玻璃**，所有玻璃效果一律直接调用 `@/components/liquid-glass` 组件原生渲染。

---

## 2. 浅色与深色双主题系统

与 [src/styles.css](../liquid-glass/src/styles.css) 完全同源，通过 `<html data-theme="light" | "dark">` 驱动 Tailwind `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));`。

### 2.1 核心 CSS Tokens

| Token | 浅色模式 (`:root`) | 深色模式 (`[data-theme='dark']`) | 用途 |
| --- | --- | --- | --- |
| `--background` | `#fbfbfc` | `#08090a` | 应用主背景 |
| `--surface` | `#ffffff` | `#0d0e10` | 纯色面板 / 表格卡片背景 |
| `--stage` | `#ececee` | `#121315` | 工作台次级舞台底色 |
| `--muted` | `#f3f3f5` | `#131416` | 弱化底色 / 表格悬停行 |
| `--foreground` | `#0b0b0c` | `#f4f4f5` | 主文字（确保对比度 `>= 4.5:1`） |
| `--muted-foreground` | `#66666e` | `#8e8f98` | 次要说明文字 |
| `--border` | `rgba(0, 0, 0, 0.08)` | `rgba(255, 255, 255, 0.075)` | 面板细边框 / 表格分割线 |
| `--brand` | `#3291ff` | `#3291ff` | 品牌选区蓝（选中文本等） |
| `--ring` | `#2788f5` | `#3291ff` | 统一 `:focus-visible` 焦点环 |
| **`--glass-surface`** | **`#ececee`** | **`#121315`** | **⚠️ 硬性规则：必须为 `#` 开头 Hex 值**，供 `controls/` (`Switch`/`Checkbox`/`RangeSlider`) 引擎采样底色 |

### 2.2 主题切换体验
- 默认点击顶部栏主题切换按钮立即更新 `<html data-theme>` 与 `localStorage`。
- 可选接入 [theme.ts](../liquid-glass/src/site/theme.ts) 同款 **`sweepPage` 光波转场**：仅在浏览器支持 `startViewTransition` 且用户未开启 `prefers-reduced-motion` 时，触发从主题按钮扩散的全屏光波切换浅/深模式。

---

## 3. 排版、行高统一与间距安全线

### 3.1 字体与字号阶梯
- 正文与 UI 控件：`Geist`（或系统无衬线字体回退）；数字、Key 前缀、Token 计数、金额、Latency 一律启用 `tabular-nums` + `Geist Mono`。
- 字号沿用套件阶梯：`text-micro` (`11px`)、`text-caption` (`12px`)、`text-ui` (`13px`)、`text-body-sm` (`14px`)、`text-body` (`15px`)、`text-lead` (`17px`)、`text-title` (`22px`)。

### 3.2 同行控件高度对齐表（硬性约束）
**禁止对任何玻璃控件手写 `h-*` 或 `scale-*`**，必须通过 `size` 属性让整行对齐到同一高度阶梯：

| 行高阶梯 | `GlassButton` / `GlassActionButton` / `GlassButtonGroup` | `GlassTabs` | `GlassInput` | `GlassSelect` / `GlassSearch` | `Switch` / `Checkbox` |
| --- | --- | --- | --- | --- | --- |
| **32px（紧凑工具栏）** | `size="sm"` | `sm` (`36px`容器) | `size="sm"` | — | `sm` (垂直居中) |
| **40px（标准控制台行）** | `size="md"`（默认） | `md` | `size="md"` | — | `md` (垂直居中) |
| **48px（突出操作/筛选行）** | `size="lg"` | `lg` | `size="lg"` | **固定 `48px`（无 `size`）** | `lg` (垂直居中) |

> [!CAUTION]
> **只要同一行出现了 `GlassSelect` 或 `GlassSearch`，整行的 `GlassButton` / `GlassInput` / `GlassTabs` 必须全部升级为 `lg` (`48px`)**。

### 3.3 防“粘连熔合”安全间距
- 引擎的 `COHESION` 机制会让间距 **`< 6px` 的两个独立 `GlassButton` 发生液态粘连合并**。
- 因此：独立按钮之间必须使用 **`gap-2` (`8px`) 或 `gap-3` (`12px`)**；若多个动作本来就属于一组（如“编辑 / 复制 / 删除”或“上一页 / 下一页”），应直接放入同一个 **`GlassButtonGroup`** 中，用 `GlassButtonGroupItem` 共享一块玻璃体。

---

## 4. 逐页组件映射蓝图 (Page-by-Page Blueprint)

| 页面 / 区域 | 核心功能 | Liquid Glass 组件选用（精确导入路径） | 普通 Tailwind / 第三方组件 |
| --- | --- | --- | --- |
| **登录 / 注册页** | 身份认证、首次进入平台 | `GlassInput` + `GlassInputError`（`.../glass-input`，外包 `@ui-sdk/react/field` `<Field>`）、主提交使用 `GlassActionButton`（`@/components/liquid-glass`，可配 `sweep={{ change }}` 在登录成功时执行全屏光波入场） | 居中纯色/微渐变网格背景（供透明玻璃折射） |
| **全局应用外壳 (App Shell)** | 左侧导航、顶部命令栏、通知中心 | 顶栏嵌入 `GlassSearch`（`.../glass-search`，多图层检索：`模型` / `API Key` / `用户` / `页面导航`）、`GlassButtonGroup`（通知/主题切换/账号头像 `GlassMenu` `.../glass-menu`）；根部挂载 `<GlassToaster />`（`.../glass-toast`） | 纯色 `aside` 侧边栏（使用 `min-h-0 overflow-y-auto` 与 `minmax(0, 1fr)`） |
| **概览仪表盘 (Dashboard)** | KPI 统计、趋势图、上游池状态 | 顶部时间切换 `GlassTabs`（`day` / `week` / `month`）；2~3 张焦点 KPI 置于带极淡径向渐变网格的容器内使用 `GlassCard` + `GlassCounter`；其余统计面板用纯色卡片 | `Recharts` 趋势面积图与柱状图（外层加 **`data-glass-skip`** 防止任何邻近玻璃扫描重绘图表 DOM） |
| **API Keys 管理** | Key 签发、配额限流、客户端一键接入 | 顶部筛选栏 `GlassInput` + `GlassButton` (`material="tinted"`)；每行操作菜单使用 `GlassDropdownMenu` 或开关 `Switch` (`.../controls/Switch`)；创建弹窗使用 `GlassDialog` (`.../glass-dialog`)；客户端接入引导页使用 `GlassTabs`（`Claude Code` / `Codex` / `Cursor`）+ `GlassSelect`（选择模型） | `@tanstack/react-table` 展示 Key 列表、额度进度条与状态 Pill |
| **上游与 Magpie 账号池** | Provider 接入、AWS Quick 多账号管理、连通性测试 | 顶部 `GlassButtonGroup`（新建 Provider / 同步全部模型）；Provider 卡片内展示账号列表与状态操作；新建/编辑用 `GlassDialog`（内部滚动区 `min-h-0 overflow-y-auto`）；**危险删除确认或禁用核心通道使用 `GlassDialog alert` 或 `GlassSlideToConfirm`**；参数调优项使用 `Switch` / `RangeSlider`（并发数/权重） | 纯色卡片分组展示每个 Provider、AWS Quick 注意事项 `Alert` 横幅与用量分钟进度条 |
| **虚拟模型与路由规则** | 模型目录、路由优先级与 Fallback 编排 | `GlassTabs` 切换“虚拟模型目录 / 路由策略”；新增规则 `GlassDialog` + `GlassSelect`（选 Provider/账号）+ `Checkbox`（能力标签：Tool/Vision/Reasoning，**务必显式传 `checked`**）；FAQs/路由说明可用 `GlassAccordion`（`variant="tiles"`） | 纯色规则编排表与单价输入框 |
| **请求日志与排查** | 多维筛选、Trace 详情抽屉 | 筛选行（`48px`）：`GlassInput` (`lg`, 搜索 `trace_id`) + `GlassSelect`（状态码/协议）+ `GlassButton` (`lg`)；日期范围快捷选择可用 `GlassPopover`（内置 `GlassDateReel` `.../glass-date-reel`） | `@tanstack/react-table` 日志主表 + 右侧纯色详情抽屉（展示 TTFT、Token 明细、`resolved_model_id`） |
| **用户与兑换码 (Admin & Billing)** | 用户调额、兑换码核销与生成 | 兑换码核销框：`GlassInput` + `GlassButton` (`lg`, `tinted`)；调额/批生成弹窗：`GlassDialog`（支持 `createConfirm()` 命令式二次确认） | 交易流水表、用户列表 |
| **在线调试台 (Playground)** | 实时流式对话、思考深度调试 | 顶部配置条：`GlassSelect`（虚拟模型）+ `GlassTabs`（`off` / `low` / `medium` / `high`）+ `Switch`（Stream 开关）；发送按钮 `GlassButton` (`tinted`) | 纯色聊天消息流（外加 `data-glass-skip`）、Markdown 代码高亮、折叠 `<details>` 思考过程 |

---

## 5. 开发期强制护栏与避坑清单

1. **禁止修改 `components/liquid-glass/` 内源码**：所有定制通过 Props、`className`、`--glass-tint` 实现。
2. **索引导入 vs 单文件导入**：只有 `GlassButton`、`GlassActionButton`、`GlassTabs`、`GlassBadge`、`GlassSlideToConfirm`、`GlassCard`、`GlassButtonGroup` 在 `@/components/liquid-glass` 导出；其余组件一律从 `@/components/liquid-glass/glass-select` 等单文件导入。
3. **`controls/` 控件的 `color` 与默认值陷阱**：
   - `Switch` / `Checkbox` / `RangeSlider` 的 `color` 属性直接传入 Canvas2D `fillStyle`，**必须传 Hex/RGB 字符串（如 `'#3291FF'`），严禁传 `var(--brand)`**。
   - `Checkbox` 源码默认 `checked = true`，**业务代码中必须显式绑定 `checked={val}`**。
4. **`GlassDialog` 布局规范**：
   - 面板本身（`GlassDialogContent`）绝不加 `overflow-y-auto`；长内容须包裹在内部 `<div className="min-h-0 flex-1 overflow-y-auto">`。
   - 必须包含 `GlassDialogTitle`。
   - 按钮顺序永远是 **`Cancel` 在前，主行动 `variant="solid"` 在后**；只有“不保存退出”这类用户未主动要求的销毁才用 `variant="destructive"`，用户主动点击删除时的确认按钮用 `solid`。
5. **`GlassAccordionItem` 禁用尺寸覆盖**：使用 `variant="tiles"` 时，禁止在 `GlassAccordionItem` 上加 `rounded-*`、`my-*`、`h-*`。
6. **`GlassBadge` 字数红线**：仅用于 Sidebar 或卡片右上角 1 个约 6 字母内的短词（如 `"New"` / `"Beta"` / `"Live"`），状态文本（如 `"Healthy · 2/2"`）必须用普通 HTML 标签。
7. **性能隔离**：Recharts 图表、Playground 流式文本流、实时倒计时等高频重绘区域必须**加 `data-glass-skip` 属性且不要置于 `clear` 透明玻璃或 `GlassCard live` 的正下方**。空平背景上的按钮使用 `material="tinted"` 而非 `clear`。
8. **不手写多余降级分支**：无需自己包 `if (webglSupported)` 或 `prefers-reduced-motion` 判断，套件全部自带 CSS 毛玻璃与静帧降级。
