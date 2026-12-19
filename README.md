# HiFive

面向 HFI 学生的学习助手。学生可以选择课程、查看参考资料、发起课程对话、分享笔记与练习。项目还提供模型接入、API 网关和管理控制台。

[课程库](https://github.com/Aoody743/hifive-courses) · [添加课程](https://github.com/Aoody743/hifive-courses/blob/main/CONTRIBUTING.md) · [产品与技术文档](./docs) · [部署](./deploy/README.md)

## 修改课程

只改课程内容时，直接在 [hifive-courses](https://github.com/Aoody743/hifive-courses) 提交 Pull Request。每门课都在独立目录中，包含课程信息、双语提示词、例题和学习资料。新课可以复制[模板](https://github.com/Aoody743/hifive-courses/tree/main/template)，无需修改这里的代码。

主页提供课程资料的 GitHub 链接。登录后，在对话框点击课程名称，选择「课程预设」，即可查看当前版本的提示词、展开或下载资料、练习例题。课程文件与同学发布的笔记分开保存。个人选课、对话和笔记不会同步到 GitHub。

## 本地运行

推荐 Node.js 24、npm 和 Git。主程序用 Git 子模块固定课程版本。主程序的源码 ZIP 不包含子模块，建议使用以下命令。

```sh
git clone https://github.com/Aoody743/hifive.git
cd hifive
git submodule update --init -- course-library
npm ci
npm run dev:server
```

在另一个终端进入项目根目录，运行 `npm run dev:web`，打开 [本地首页](http://127.0.0.1:5173)。如果只想临时体验，可用 `STORAGE_DRIVER=memory npm run dev:server` 启动服务端。默认开发模式将状态保存在 `apps/server/.hfi-data/`，只监听本机。开发环境内置演示账号，见 [store.ts](./apps/server/src/db/store.ts) 的 seed 方法。请勿将开发服务器暴露到公网。

环境变量见 [.env.example](./.env.example)，启动前通过 shell 或进程管理器注入。实际模型服务需要配置供应商和路由。生产环境需单独配置密钥、数据库、邮件和首个管理员，详见[部署说明](./deploy/README.md)。

## 课程如何上线

1. 维护者审核课程库 Pull Request，检查资料来源、教学准确性和提示词。不得加入请求学生凭证、绕过平台规则、执行外部操作的指令。格式校验无法判断教学质量。
2. 在主程序根目录执行下列命令。更新命令会将课程子模块切到远端 `main` 的最新提交，先提交或保存本地课程修改。检查从上次发布起的全部改动。
   ```sh
   npm run courses:update
   git diff --submodule=log -- course-library
   git diff --submodule=diff -- course-library
   npm run typecheck
   npm run build
   npm test
   ```
3. 审核通过后，将 `course-library` 的版本变更提交到主程序仓库，使用同一提交构建并部署前后端。需要回退时恢复此前的子模块版本并重新构建。课程库合并后，GitHub 上的文档立即更新，应用仍使用已发布版本。

开发时可在 `course-library/courses/` 下编辑，执行 `npm run courses:check` 校验，或 `npm run courses:build` 重新生成并编译共享包。改动后重启开发进程。只要新增符合格式的目录，课程就会进入搜索、选课、对话和笔记筛选。新课默认采用学科图标。TOEFL 专项练习仍限原有的两门英语课程。

## 实现与验证

| 位置 | 职责 |
| --- | --- |
| [packages/shared](./packages/shared) | 类型、协议、课程搜索和[课程校验与生成](./packages/shared/scripts/courses.mjs) |
| [apps/server](./apps/server) | Hono 服务、课程上下文、模型网关、存储和管理接口 |
| [apps/web](./apps/web) | React 和 Vite 前端、课程选择、对话、活动、笔记与控制台 |
| [course-library](https://github.com/Aoody743/hifive-courses) | 固定到已审核提交的课程源文件 |
| [liquid-glass](https://github.com/bilalgursen/liquid-glass) | 上游只读设计参考，按需初始化。实际使用的组件及其 [MIT 许可](./apps/web/src/components/liquid-glass/LICENSE) 在前端目录 |

构建时只读取课程 JSON 和 UTF-8 文本，不执行课程库里的代码。网页打包课程元数据和示例，服务端另行加载生成的提示词和资料。运行时无需 GitHub 令牌或外网连接来读取课程。

`GET /api/v1/playground/courses/:courseId` 需要登录，返回双语提示词及文件。课程对话按界面语言发送 `courseLanguage`（`zh` 或 `en`）。未指定时根据提问中是否含汉字选择。服务端按课程 ID 取教学提示词，把对应语言和通用文件作为参考数据附在本次模型请求中。资料正文不会写入学生的聊天记录。普通对话和直接 API 网关调用不会使用课程预设。

完整检查按顺序执行 `npm run typecheck`、`npm run build`、`npm test`。服务端测试使用编译产物、临时存储和模拟上游。设计和规划文档中保留了早期设想，运行方式及课程流程以本页为准。
