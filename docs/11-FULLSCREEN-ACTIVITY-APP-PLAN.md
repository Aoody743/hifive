# 11 · 全屏学习活动 App 实施方案

**状态：** 首个 C-Test 端到端切片已实现；完整考试与独立活动持久层待实施  
**更新：** 2026-12-18  
**目标：** 将 `ctestcreator` 展示的 TOEFL C-Test 练习做成 Hifive 内的全屏独立学习 App，并为 TOEFL 其他题型、SAT 和校内学科复用活动框架。

## 本轮落地

- 登录用户在 Y9/Y10 GE 请求通用练习，或明确请求 C-Test / Complete the Words，可生成十空原创活动；咨询、否定、讲评和明确的其他题型不会强行转为 C-Test。
- 聊天卡片是可新标签打开的链接，显示服务端最新作答进度；全屏练习保留来源聊天，刷新后返回也可恢复已保存的来源对话。
- 实现行内输入、自动跳空、题号/键盘导航、正向用时、自动保存、刷新恢复、离线草稿、版本冲突提示和显式重新载入。
- 提交先完成答案保存，再按 `expectedVersion` 提交；判分只在服务端进行，重复提交返回同一结果，重做创建新 attempt。提交前的公开 DTO 不含答案键或解释。
- 结果页显示逐空正误与解释、固定的提交用时；“问 AI 讲解”将原文和已提交结果准备到独立的 GE 讲评对话，用户确认发送。来源聊天的未发送草稿和附件不混入讲评，AI 不能通过讲评修改评分。
- 当前活动仍使用项目现有的加密快照持久化，支持现有单进程部署；没有完成独立活动关系表、跨进程并发写入或正式考试模式，不能按多实例考试服务部署。

下文保留产品与扩展方案；涉及 deadline、独立数据表、题型 registry、媒体和 SAT 的部分属于后续目标，不代表本轮已经上线。

## 1. 已确认的产品形态

- 活动从聊天或课程中以文件卡片的形式出现，点击后像打开文件一样进入独立全屏页面。
- 活动页面使用 Hifive 品牌。标题栏显示现有 `HfiLogo` 和考试/部分名称，不使用外部作者的头像或品牌素材。
- 首个活动采用 `ctestcreator` 展示的 TOEFL Complete the Words / C-Test 填词体验。
- 首版只表示一项 TOEFL 风格的练习，不声称是完整 TOEFL Reading 模拟或官方题目、官方评分。
- 后续通过注册不同题型模块扩展，不把 TOEFL 的题目逻辑写死在聊天页或通用外壳内。

## 2. 参考仓库评估

参考项目包含三部分：Agent 写题指引、括号短文的结构校验/HTML 渲染脚本、单题离线练习页。其交互参考包括行内缺字、按缺字长度绘制输入位置、输入后自动跳到下一空、计时、提交、逐空显示答案和重做。

它适合作为题型和交互原型，不是可直接集成的 Hifive 活动引擎：页面独立运行，答案写在浏览器 HTML 中；计时为正向计时，无到时提交、自动保存、账户隔离、attempt 恢复或 AI 讲评接口。渲染脚本能做结构校验，但不能证明短文事实准确、答案唯一或评分合理。仓库根目录目前没有列出许可证文件，因此实现上应独立重建交互与结构，不直接复制其头像、HTML/CSS/JS 模板或脚本，除非之后确认获得相应授权。

参考资料：<https://github.com/zjlstepper/ctestcreator>。HFI 当前已有 `HfiLogo`、聊天生成文件卡片和文件预览模式，可复用品牌及入口模式；`router.ts` 仅支持静态路由，需补动态活动路由。活动运行时不应使用文件预览对话框、iframe 或 `hifi-ui` 来承载整场练习：它需要专用输入、倒计时、恢复和服务端评分行为。

## 3. 体验流程

1. 学生在 GE 聊天中提出主题/难度，或从课程活动入口选择 C-Test。
2. AI 经结构化活动生成操作返回题目草稿。服务端校验题型结构和内容限制，未通过时重试一次或返回可理解的生成失败状态。
3. 服务端保存不可变的活动题面，并在聊天中显示 Hifive 活动卡片，含标题、题型、“原创练习”标记和最新作答状态。
4. 学生打开卡片，进入全屏活动说明页，可开始新 attempt 或继续未完成 attempt。
5. 作答页以全屏考试布局显示 Hifive 标识、TOEFL Reading / Complete the Words、保存状态、剩余时间/用时及提交操作。
6. 每个缺词答案自动保存。C-Test 首版提供键盘操作、自动跳空、题目状态、提交确认和断线恢复。
7. 提交后由服务端判分，显示总答对数、逐空正误、正确词、简明解释，并提供“问 AI 讲解”操作。
8. 退出后回到来源聊天/课程；再次打开活动卡片时能看到已完成结果或继续尚未提交的 attempt。

离开全屏页的返回行为优先使用浏览器历史；直接打开链接时回到学习首页。页面返回按钮先同步答案，失败时留在当前页提示重试；浏览器关闭前对未同步答案发出提示。当前标签的离线草稿使用按账号/attempt 隔离的 `sessionStorage`，关闭标签后不承诺恢复未同步草稿，跨设备只恢复服务端已保存答案。首版不限时；以后限时活动才需要到时提交或锁定。

## 4. 全屏 App 布局

使用 Hifive 自有组件和品牌变量实现，参考题型工作流而非复制原 HTML 外观。

```text
┌─────────────────────────────────────────────────────────────┐
│ Hifive   TOEFL Reading · Complete the Words   Saved   14:32 │
├─────────────────────────────────────────────────────────────┤
│ Questions 1–10       Answered 6 / 10        Submit           │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│              Original academic paragraph                   │
│        inline prefixes + accessible missing-letter fields  │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│  1  2  3  4  5  6  7  8  9  10                  Previous Next│
└─────────────────────────────────────────────────────────────┘
```

- 独立全屏路由占满应用视口，隐藏常规侧栏/聊天输入，但保留清晰的返回/退出控制。
- 桌面端使用稳定的阅读列宽和底部题号导航；窄屏下题号横向滚动，提交和计时仍可见，输入不被键盘遮挡。
- 当前缺词输入使用原文行内语境；未作答、已作答、当前焦点、提交后的正确/错误分别有清晰状态。
- 计时器使用服务端 `deadlineAt` 作为依据。练习模式可显示用时；限时活动显示剩余时间。是否隐藏计时只影响显示，不暂停计时。
- 提交后锁定该 attempt；重做创建新 attempt，保留旧结果。
- 所有输入有可访问名称，题号导航支持键盘，状态变更用读屏 live region 播报；不能只依赖颜色表示正误。

## 5. 前后端结构

### 前端

- 在 `App.tsx` 增加全屏活动路由分支，让活动页脱离常规 `AppShell` 布局。
- 在 `router.ts` 支持 `/activities/:activityId` 和 `/activities/:activityId/attempts/:attemptId` 两种动态路径。
- 添加通用 `ActivityAppShell`：Hifive 品牌栏、返回、保存状态、计时、进度和提交框架。
- 首个题型组件为 `toefl/CompleteTheWords.tsx`，由 `ActivityPage` 调用；后续出现第二个题型时再建立 renderer registry，共用会话协议。
- 聊天侧增加活动文件卡片，遵循 `ChatNoteFile` 的可打开文件卡片模式，但显示活动元数据和完成状态。
- 页面刷新、路由返回、重新打开卡片都从服务端重新加载活动与 attempt 状态，不以 React 本地 state 作为唯一数据源。

当前模块边界：

```text
apps/web/src/pages/ActivityPage.tsx
apps/web/src/components/activities/ActivityFileCard.tsx
apps/web/src/components/activities/toefl/CompleteTheWords.tsx
apps/web/src/pages/activity.css
apps/web/src/lib/useActivitySession.ts
apps/web/src/lib/activities.ts
apps/web/src/lib/activityIntent.ts
```

### 活动与 attempt 数据

`ActivityVersion` 保存题面、提示、题型设置、内容 schema 版本、评分 schema 版本和生成来源；版本一经 attempt 使用不可变。题面拆为公开部分和私密答案部分：

```ts
type CTestVersion = {
  schemaVersion: 1;
  activityType: 'toefl.complete_the_words';
  title: string;
  topic: string;
  difficulty: string;
  timeLimitSeconds?: number;
  passage: Array<{ type: 'text'; value: string } | {
    type: 'gap'; id: string; prefix: string; missingLength: number;
  }>;
  answerKey: Array<{
    gapId: string; acceptedAnswers: string[]; fullWord: string; explanation: string;
  }>;
};
```

返回给作答页的 `publicSpec` 不得包含 `acceptedAnswers`、完整目标词或解释；这些答案只在提交/复盘授权后由服务端返回。生成、预览和作答接口不能把完整答案 JSON 嵌进 HTML 或前端 bundle。

### 服务端接口

```text
POST   /api/v1/activities/generate       生成、校验并保存练习
GET    /api/v1/activities/:activityId    读取公开题面和最新 attempt
POST   /api/v1/activities/:activityId/attempts  创建/继续；restart:true 创建新 attempt
GET    /api/v1/activity-attempts/:attemptId   恢复 attempt；已提交时带 result
PATCH  /api/v1/activity-attempts/:attemptId/responses  全量保存答案
POST   /api/v1/activity-attempts/:attemptId/submit     幂等提交并判分
```

保存体为 `{ responses: Record<gapId, string>, expectedVersion: number }`，其中空对象会清空答案；提交体为 `{ expectedVersion: number }`。新 attempt 的 `version` 从 0 开始，每次保存或首次提交递增，旧版本返回 409 且不覆盖状态。已提交 attempt 的重复提交返回原始结果。接口按当前账号校验所有权，私有响应使用 `Cache-Control: private, no-store`。

当前 `store.activities` 保存固定公开题面与私密答案键，`store.activityAttempts` 保存版本、答案和结果；`persistence.ts` 仍是整份加密快照，沿用已有 file / Postgres 快照驱动。旧 attempt 缺少 version 时迁移为 0。没有活动更新接口；新题和重做分别创建新活动/attempt。

后续正式持久层需要独立的 `activity_versions`、`activity_attempts`、`activity_responses` 和可选 `activity_events`，并在数据库事务中完成版本比较与写入。当前同步比较只保护同一服务进程，不等于跨进程 CAS；快照增长、活动目录和历史查询也尚未解决。

### AI 操作

HFI 的聊天目前不执行上游 tool calls。第一阶段通过服务端的受校验 `generate_activity` 操作接入现有模型调用路径：模型只返回 JSON，服务端负责 schema 校验、结构校验、生成重试、存储及向聊天回传活动卡片事件。后续统一加入 `open_activity`、`get_attempt_state` 和 `explain_result` 操作。

- 活动生成仅允许 `exploration` 或 `practice`；Assessment 只能打开平台发布的固定版本。
- 作答过程中不给 AI 返回正确答案，也不允许 AI 修改答题状态。
- 提交后 AI 可读取本 attempt 的答案和判分结果，只能解释，不覆盖规则评分。
- 评分至少区分 `rule`、`ai_assisted` 和 `manual`；本 C-Test 首版使用规则评分，AI 生成逐空讲解。

## 6. 首个活动的内容规则

- 仅作为原创 TOEFL 风格 Complete the Words 练习。
- AI 返回原文、缺词位置/前缀、标准答案、可接受变体、逐空解释、主题、难度和内容来源声明。
- 服务端验证段落长度、句子边界、缺词数量、每个缺口位置、答案与前缀拼接、重复缺词、字符长度及答案字段完整性；根据所采用的题型规范进行一致性检查。
- 提示词要求语法自然、事实有据、上下文线索充分；单独的模型自检不作为“答案唯一”的证明。
- 生成失败时不发布半成品；后续补充学生报告歧义/错误与平台停用版本的管理流程。
- 题目卡片与结果显示“原创练习 / TOEFL 风格练习”，不显示官方考试分数换算。

在完整考试模块发布前，以最新 ETS 官方考试说明核对题数、时限、交互规则和题型命名；首个 C-Test 活动不把单题练习时长描述成官方 section 时限。

## 7. 扩展方式

统一外壳与 attempt 协议承担启动、身份权限、导航、计时、自动保存、提交、复盘和历史；模块负责题面布局、输入类型、媒体能力及评分映射。

| 阶段 | 新增活动模块 | 特殊能力 |
| --- | --- | --- |
| 1 | TOEFL Complete the Words | 行内缺字、逐空状态、规则判分 |
| 2 | TOEFL Reading 的其他题型 | 多段阅读、单选/多选、题号/段落定位 |
| 3 | TOEFL Listening | 音频播放、播放策略、媒体断点恢复 |
| 4 | TOEFL Speaking / Writing | 麦克风权限、录音/长文、上传失败恢复、rubric |
| 5 | SAT Reading and Writing / Math | 文本证据、数学输入、计算器/工具能力配置 |
| 6 | 其他课程活动 | 单选、多选、短答、长文、数值、排序、图形探索和学科 rubric |

新活动只需注册 schema、renderer、能力声明和评分器；不得自行造一个仅能局部运行、没有 attempt 接口的单页练习。通用 `hifi-ui` / `hifi-draw` 继续服务于非计分探索，不用来代替正式题型 renderer。

## 8. 实施阶段与交付

### A. 活动运行底座

- 添加动态路由和全屏 ActivityAppShell。
- 增加活动版本、attempt、response 的服务端模型和持久化接口。
- 实现账号隔离、自动保存、恢复、幂等提交和固定版本引用。
- 接上聊天活动卡片和深链接。

### B. C-Test 端到端切片

- 定义 C-Test 输入/输出 schema、生成提示、服务端结构校验和生成失败反馈。
- 实现题面行内缺字控件、计时器、键盘导航、保存状态、提交、评分与复盘。
- 打通“聊天请求生成 → 活动卡片 → 全屏作答 → 服务端评分 → AI 讲解”。
- 支持桌面与手机视口，退出/刷新/网络断开后可继续。

### C. TOEFL Reading 扩展

- 在同一活动 renderer registry 添加题型，不改 attempt 状态契约。
- 支持多题、共享文本、标记、题号导航、section 计时和提交。
- 为考试模拟模式加入发布/审核固定题包、答案揭示策略和官方时限版本。

### D. TOEFL 多模态、SAT 与课程活动

- 分别补媒体/录音/长文本/数学工具能力，不将这些能力伪装成静态 HTML。
- 定义每种评分的依据、可接受答案和反馈时机；AI 评分必须标明辅助性质。
- 建立活动目录和学科模块验收清单；读取学习进度由 attempt 结果而非聊天更新时间统计。

## 9. 首版验收标准

1. GE 对话可请求生成一个原创 C-Test，并在对话中显示可打开的 Hifive 活动卡片。
2. 卡片在新标签/刷新后仍指向同一活动；只有活动所有者能访问私有生成活动和 attempt。
3. 全屏活动使用 Hifive 品牌，不出现外部作者头像、标题或素材。
4. 学生可用键盘和触屏完成 10 个缺词；输入状态、焦点、未作答题目和计时都可见。
5. 答案自动保存；刷新、离开后重新进入能恢复服务端答案和用时。当前标签未同步草稿可刷新恢复。
6. 重复提交不会重复判分或覆盖结果；版本冲突不静默覆盖。超时边界留待限时模式实现。
7. 提交前网络返回和前端数据不包含答案键；提交后服务端给出逐空结果。
8. AI 可对提交结果逐空讲解，但讲解不能改写分数或 attempt 状态。
9. 手机键盘不会遮住当前缺口和提交操作；窄屏题号可导航。
10. 会话和题型组件分离；第二个 renderer 的 registry 及更多题型验收留待后续实现。

## 10. 待锁定事项

本轮已采用以下默认值，尚未完成的扩展明确列出：

- 首版身份：仅登录用户使用；生成活动和结果按账号保存。
- 首版模式：`practice`；题目为 AI 原创，提交后立即显示答案和解释；重做创建新 attempt。
- 首版计时：活动默认显示正向用时，不限制时间；以后严格模拟用 deadline 倒计时。
- 首版题量：参考 C-Test 单篇十空体验；结构细节以编码时对照的 ETS 官方题型说明为准。
- 生成内容：AI 在当前聊天创建；同时在 GE 活动页提供独立“生成练习”入口可作为下一小版本。
- 保存范围：跨刷新、跨浏览器和跨设备均从服务端恢复；聊天本身暂时仍是浏览器本地历史。
- 数据库落地：本轮仍是现有单进程快照；独立实体、数据迁移、备份恢复演练和多实例并发必须在正式考试/规模化部署前完成。

## 11. 关联文档

- [09 · 学习活动与 AI 协议草案](./09-ACTIVITY-AND-AI-PROTOCOL.md)
- [10 · 待确认的产品决策](./10-PRODUCT-DECISIONS-TO-CONFIRM.md)
- [07 · 学生产品设计](./07-STUDENT-PRODUCT-DESIGN.md)
