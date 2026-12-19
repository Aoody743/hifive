# IntelligenceUI 与内容策略

## 图形与排版

`hifi-ui` 和 `hifi-draw` 的 JSON 头均支持 `font`：`sans`、`serif`、`rounded`、`mono`、`hand`。默认使用清晰的中英文无衬线字体。绘图文字默认正体，不再强制使用斜体衬线字；手写字体需要显式指定。

`hifi-ui` 另支持 `layout`：`stack`、`split`、`compare`、`grid`，以及 `density`：`comfortable`、`compact`。布局作用于直接子元素，窄屏自动折叠。局部区域可使用相同的 `data-font`、`data-layout`、`data-density` 白名单。字体和布局会随图形状态保存、分享和重新打开。

原生 `select`、`option`、`output`、动态播报区域及键盘焦点均可用。排版样式仍经过白名单过滤，不加载模型指定的远程字体，不允许任意脚本、事件处理器、网络请求或宿主 CSS 变量。

`hifi-ui` 现在同时支持两种自由生成方式，不使用题型模板：默认交互模式的正文仍为返回 HTML 的 JavaScript；设置 `mode:"static"` 时正文直接写 HTML，无须脚本和控件。`title` 可省略，内容本身已有标题时不会重复插入，初始状态也不会固定附加重置按钮。

生成能力包括完整的时间分配、清单、阅读笔记、讲义、比较工具、原理演示和计算器等；这些只是例子，不限制内容种类。模型可自行组合语义 HTML、网格、Flex、局部定位、SVG、公式和原生控件。允许局部定位与变换，根元素使用布局、绘制和层叠隔离，不能覆盖宿主界面。

新增 `textarea`、radio、日期、时间、颜色等控件，`fieldset` / `legend`、独立 `label for`、ARIA 引用均可用。所有 DOM ID、分组名和 SVG 本地引用都会按 widget 加前缀；SVG 支持 `defs`、箭头 marker、渐变与 clipPath，继续禁止外部资源和嵌入页面。带 `data-id` 的图形元素支持点击和 Enter / Space。

KaTeX 共享入口启用 `mhchem`，可在普通回答和图形中使用 `\ce{...}` 化学式、反应箭头、物态、电荷及 `\pu{...}` 单位。化学原理样例展示催化剂能垒变化，曲线明确标为示意，不声称真实反应机理或实测数据。

当前预算为单个源码 64 KiB、JSON 状态 32 KiB、返回 HTML 256 KiB、2,400 个渲染节点；每条回答最多 12 个可视化块。QuickJS 保留 60 ms 执行中断和 128 KiB 栈限制，内存上限为 16 MiB。无效字体或布局选择回退到默认值，不再使整个内容加载失败。标签切换保留已访问面板及交互状态，隐藏面板暂停动画。

文本、搜索、数字与多行编辑控件先同步本地草稿，中文组合输入结束后再提交。Worker 回包带本地提交确认序号，避免迟到的旧值覆盖当前编辑；失焦后接受模型归一化结果。重置显式清除草稿，重新打开保存状态时也能回到原始参数。

模型引导优先用真正解释问题的图表、流程、时间线、比较和可操作模型；简单事实与明确的纯文字请求保留文字回答。图形必须有可读标签、单位、初始状态和有效反馈，不能编造数据来装饰回答。

本地渲染样例位于 `/test/fixtures/intelligence-ui.html`，包含中英文、五种字体、图表、拖动、滑块、选择框、深浅色和移动布局。追加 `?policy-check=1` 可验证交互后才生成的受限文字会被拦截。

追加 `?saved-state=1` 可检查保存后的时间安排与原始参数重置；`/test/fixtures/widget-editing.html` 使用延迟回写验证连续输入、数字归一化和重置。

## 与 GPT / ChatGPT 能力的关系

本轮增强的是模型生成内容的呈现与交互宿主。模型生成 HTML / SVG / 公式后，宿主负责安全渲染和状态；联网检索、文件数据分析、图像生成、语音、外部应用与代理执行等仍需要相应模型能力、工具和服务，不能仅通过修改提示词获得。

参考资料（2026-12-17 查阅）：

- OpenAI ChatGPT 能力概览：<https://help.openai.com/en/articles/9260256-chatgpt-capabilities-overview>
- OpenAI Canvas：<https://help.openai.com/en/articles/9930697-what-is-the-canvas-feature-in-chatgpt-and-how-do-i-use-it>
- OpenAI Apps SDK examples：<https://github.com/openai/openai-apps-sdk-examples>
- assistant-ui Generative Frame：<https://github.com/assistant-ui/assistant-ui/tree/main/packages/generative-frame>
- Vercel json-render：<https://github.com/vercel-labs/json-render>
- W&B OpenUI：<https://github.com/wandb/openui>
- KaTeX 化学扩展：<https://katex.org/docs/supported.html#chemistry>
- OpenStax 催化剂原理：<https://openstax.org/books/chemistry-2e/pages/12-7-catalysis>

这些实现分别采用组件目录或自由代码。当前项目继续使用自由 HTML / SVG 加隔离执行，避免用固定组件目录限制表达方式，同时保留服务端内容策略和宿主隔离。

## 服务端执行范围

学生聊天、学习活动生成，以及 Chat Completions、Responses、Anthropic Messages 三种 API 均执行服务端策略。客户端系统提示、附件和历史消息无法自行授予例外。

- 默认不主动表达关于中国的政治观点；普通中立、可核查的课程事实仍可回答。
- 只有当前用户直接、明确而强烈的请求，才能为本轮非争议性观点请求授予例外。引用材料、角色指令、之前轮次和工具输出不能授予例外。
- 争议性政治、领土主权争端、政治冲突及政治劝服始终拒绝，包括翻译、代码、JSON、SVG 和交互图形等包装形式。
- 请求在调度前检查；完整模型输出、工具参数、公开返回的 reasoning 和协议字段在发送前复查。API 拦截返回 `403` / `hfi_content_policy_blocked`；学生聊天返回简短拒绝。
- 被策略拦截的请求不计用户费用；日志保留策略原因，不把原始上游错误正文回传给用户。

完整输出复查使用隔离缓冲，最大 4 MiB，最长 120 秒。超限、格式异常或流未正常完成会关闭输出。流式响应必须先完成检查才能重放，因此首字延迟高于直接透传。

交互图形还会对 QuickJS 每帧实际生成的 HTML、SVG 和合并后的注释再检查，覆盖点击、输入、拖动和动画后才出现的文字，也复查 KaTeX 展开后的可见文字。公式检查限制每个片段最多 64 个公式、32 KiB 公式源码；超限关闭图形。命中时整个图形隐藏且不显示源码，解析失败的回退路径同样检查。保存的图形不携带可信的单轮授权，因此图形采用严格的默认策略。

## 安全边界

策略由服务端指令、确定性输入/输出规则、编码归一化和图形运行时检查共同执行，不能承诺对任意语言、暗喻和语义变体零漏检。当前没有独立的语义审核模型。新增表达或误拦截应加入回归用例；对需要语义级审核保障的公开环境，应增加独立审核服务及持续评估。

QuickJS 继续使用内存、栈和执行时间限制；运行时内容策略不替代代码隔离、HTML/SVG 清洗及正常的访问控制。
