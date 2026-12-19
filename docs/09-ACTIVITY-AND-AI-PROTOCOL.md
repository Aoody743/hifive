# 09 · 学习活动与 AI 协议草案

**状态：** 扩展协议草案；首个 C-Test 切片已落地  
**目的：** 为 TOEFL/SAT 仿真、GE 练习和其他学科建立同一套活动、作答、评分与 AI 操作契约。  
**原则：** 受控考试活动和开放式 `hifi-ui` / `hifi-draw` 探索共存，但二者不能混用为同一可信度等级。

2026-12-18：本文的通用实体、考试模式和 AI 操作属于后续协议目标，不是当前全部可调用 API。已实现的十空原创 C-Test、版本化保存、规则评分、讲评入口和实际 endpoint 见 [11 · 全屏活动实施](./11-FULLSCREEN-ACTIVITY-APP-PLAN.md)。当前仍使用单进程快照持久化，没有完整 TOEFL/SAT、正式 assessment 或跨进程事务保证。

## 1. 能力分层

| 层级 | 用途 | 是否可计入成绩 | 是否允许 AI 操作 | 典型实现 |
| --- | --- | ---: | ---: | --- |
| `exploration` | 概念探索、图示、拖动、即时提示 | 否 | 可 | `hifi-ui` / `hifi-draw` |
| `practice` | 题型练习、逐题讲评、非正式计时 | 可选 | 可 | 受控 ActivitySpec |
| `assessment` | 模拟考试、严格计时、提交后评分 | 是 | 受限 | 受控 ActivitySpec + attempt |

AI 生成的 HTML 或 SVG 只能默认属于 `exploration`。只有注册到活动目录、通过 schema 校验并绑定题目版本的内容，才能进入 `practice` 或 `assessment`。

## 2. 核心实体

### ActivityDefinition

活动模板的稳定身份，按考试/课程/学科归类。

```ts
type ActivityDefinition = {
  id: string;
  kind: 'exam_simulation' | 'practice_set' | 'lesson_activity';
  subject: string;
  courseId?: string;
  exam?: 'toefl' | 'sat' | 'school_course' | 'custom';
  section?: string;
  mode: 'exploration' | 'practice' | 'assessment';
  title: { zh: string; en: string };
  version: number;
  status: 'draft' | 'published' | 'retired';
};
```

### ActivityVersion

不可变的题目、媒体、说明、时间和评分规则版本。已开始的 attempt 永远引用固定版本，不随题库更新。

```ts
type ActivityVersion = {
  activityId: string;
  version: number;
  timeLimitSeconds?: number;
  sections: Array<{
    id: string;
    title: string;
    timeLimitSeconds?: number;
    items: Array<{
      id: string;
      type: 'single_choice' | 'multi_choice' | 'short_text' | 'long_text'
        | 'speaking' | 'listening' | 'ordering' | 'numeric' | 'interactive';
      prompt: string;
      choices?: Array<{ id: string; label: string }>;
      media?: Array<{ id: string; kind: 'audio' | 'image' | 'video'; url: string; transcript?: string }>;
      responsePolicy: { maxLength?: number; allowRetry?: boolean; revealAnswer: 'after_submit' | 'after_review' | 'never' };
      scoring: { kind: 'exact' | 'rubric' | 'ai_assisted' | 'manual' | 'none'; rubricId?: string };
    }>;
  }>;
};
```

### Attempt 与事件

```ts
type Attempt = {
  id: string;
  userId: string;
  activityId: string;
  activityVersion: number;
  mode: 'exploration' | 'practice' | 'assessment';
  status: 'created' | 'in_progress' | 'submitted' | 'scored' | 'reviewed' | 'abandoned';
  startedAt: string;
  deadlineAt?: string;
  submittedAt?: string;
  score?: { raw?: number; scaled?: number; label?: string; source: 'rule' | 'ai' | 'manual' };
};

type AttemptEvent = {
  id: string;
  attemptId: string;
  sequence: number;
  type: 'open' | 'navigate' | 'response_saved' | 'hint_requested' | 'audio_played'
    | 'recording_started' | 'recording_stopped' | 'submitted' | 'feedback_opened';
  itemId?: string;
  payload: Record<string, unknown>;
  createdAt: string;
};
```

事件必须幂等或带递增 sequence。服务端保存最终 response 快照和事件摘要；不把每一次鼠标移动都作为永久事件，拖动活动应做节流或只保留最终状态与关键操作。

## 3. API 草案

```text
GET    /api/v1/activities?courseId=&exam=&section=&mode=
GET    /api/v1/activities/:activityId/versions/:version
POST   /api/v1/attempts
GET    /api/v1/attempts/:attemptId
PATCH  /api/v1/attempts/:attemptId/responses/:itemId
POST   /api/v1/attempts/:attemptId/events
POST   /api/v1/attempts/:attemptId/submit
POST   /api/v1/attempts/:attemptId/review
```

要求：

- 所有接口按用户和课程权限隔离。
- `PATCH response` 和 `submit` 必须接受幂等键。
- 超过 `deadlineAt` 的 assessment 只能执行到时提交，不能继续改答。
- 题目内容、答案、评分规则和媒体权限由服务端决定，客户端不能把活动升级为 assessment。
- 评分结果标明 `rule`、`ai` 或 `manual`，并保留 rubric/version。

## 4. AI 操作协议

优先使用服务端注册的工具；上游不支持原生 tools 时，用同一组操作的受校验 JSON envelope，不让模型直接写数据库或任意 HTML。

```ts
type ActivityOperation =
  | { name: 'create_activity'; input: { activityId: string; mode?: 'exploration' | 'practice' } }
  | { name: 'open_activity'; input: { activityId: string; version?: number } }
  | { name: 'get_attempt_state'; input: { attemptId: string } }
  | { name: 'record_response'; input: { attemptId: string; itemId: string; response: unknown; idempotencyKey: string } }
  | { name: 'submit_attempt'; input: { attemptId: string; idempotencyKey: string } }
  | { name: 'explain_result'; input: { attemptId: string; itemId?: string; language: 'zh-CN' | 'en' } };
```

### 操作边界

- `create_activity` 只能从已注册模板或 `exploration` 生成；AI 不能自行声明考试真题或官方评分。
- `open_activity` 返回活动版本、当前 attempt 和允许的 UI capabilities。
- `get_attempt_state` 返回脱敏的当前答案、剩余时间、完成度和可见反馈。
- `record_response` 记录结构化答案；长文本和录音使用受控附件引用，不把二进制塞进聊天消息。
- `submit_attempt` 只允许一次有效提交；重复请求返回同一结果。
- `explain_result` 可以读取评分依据，但不能修改评分来源。

工具返回值必须包含 `operationId`、`attemptId`、`activityVersion` 和 `stateVersion`。客户端用 `stateVersion` 检测旧状态，避免 tab 或网络重试覆盖新答案。

## 5. TOEFL/SAT 适配原则

考试题型和界面以活动目录驱动，不直接把考试 UI 写死在 GE 聊天页。每个考试首发前要确认：

- 首发 section、题型、计时和导航规则。
- 题源是自有题、授权题还是仅做风格练习；界面不能暗示官方真题或官方评分。
- 听力媒体、字幕/原文显示时机、播放次数、倍速和断点恢复。
- 口语录音权限、录音失败恢复、转写和 AI 评分标注。
- 写作字数、保存频率、提交后是否锁定以及 rubric 展示。
- SAT 类活动是否需要计算器、标注、跨模块工具和自适应分段。

本项目不能把考试规则、题目来源和评分可信度交给模型临时决定；这些必须在 ActivityVersion 中固定。

## 6. 其他学科的注册方式

每门学科注册自己的题型和评分器，但复用同一 attempt/API/UI 外壳：

| 学科 | 首批建议验证的活动 | 评分来源 |
| --- | --- | --- |
| GE/English | 阅读证据、语法选择、短写作 | exact + rubric |
| 数学 | 分步解题、数值题、图形探索 | exact + structured steps |
| 物理/科学 | 实验变量、图形解释、计算题 | exact + rubric |
| 社科/文学 | 证据选择、论点组织、文本分析 | rubric |

`hifi-ui` / `hifi-draw` 仍可作为探索和即时反馈层；正式题目必须把最终 response 映射到 `AttemptEvent` 和 item response。

## 7. 前端状态要求

- 活动页、聊天页和 AI 工具共享 `attemptId`，而不是只共享一段 HTML。
- 切换 tab、刷新、返回聊天和跨设备继续都从服务端 stateVersion 恢复。
- 计时器以服务端 deadline 为准，客户端只做显示。
- 断线时保留本地未同步事件，恢复后按 sequence 重放；冲突提示不能静默覆盖答案。
- 取消 AI 请求不应删除已经保存的学生作答。

## 8. 最小验收清单

1. AI 在 GE 对话中创建一个 `practice` 活动，客户端打开真实题目 UI。
2. 学生完成一道选择题和一道短文本题，刷新后答案仍存在。
3. AI 能读取当前 attempt，针对学生已选答案给出讲评。
4. 提交后题目锁定，重复提交返回同一结果。
5. 计时到期自动提交，跨 tab 不会互相覆盖。
6. 一个 listening 或 speaking 题型在权限拒绝、录音失败和网络中断时都有恢复路径。
7. 同一 attempt 可以从聊天、课程页和学习进度页打开。
8. `exploration` 交互不会被错误显示为正式考试分数。

