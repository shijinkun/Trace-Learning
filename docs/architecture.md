# 芽迹的代码与数据流

同一位使用者在芽迹里有两种身份。个人学习和模拟练习用访客 Cookie 识别，真人讨论用独立的设备凭据识别。两者的记录分开保存。理解这条边界，就能解释为什么重启后计划还在，聊天室却可能消失。

## 从哪里读代码

| 功能 | 浏览器端 | 服务端 |
| --- | --- | --- |
| 应用入口 | [app.js](../public/app.js) 组装页面和交互，[bridge.js](../public/bridge.js) 读写学习档案 | [server.js](../src/server.js) 启动服务，[app.js](../src/app.js) 分发静态文件与 API 请求 |
| 个人学习 | [workspace-writer.js](../public/workspace-writer.js) 将写入排队，避免同时覆盖状态 | [learning.js](../src/learning.js) 校验档案，[database.js](../src/database.js) 在 SQLite 事务中核对版本 |
| 伙伴问答 | [pal-conversation.js](../public/pal-conversation.js) 供首页和随身小窗共用，处理发送按键、消息与引用 | [assistant.js](../src/assistant.js) 调用 [local-engine.js](../src/local-engine.js) 检索资料，按当前模式生成回答 |
| 真人讨论 | [social-client.js](../public/social-client.js) 轮询会话，[social-ui.js](../public/social-ui.js) 处理发言、授权与复盘预览 | [social.js](../src/social.js) 校验成员资格和消息可见范围，[social-review.js](../src/social-review.js) 组织复盘 |
| 模拟练习 | [group-ui.js](../public/group-ui.js) 展示模拟对话和分工草稿 | [group.js](../src/group.js) 按访客保存练习，[group-engine.js](../src/group-engine.js) 生成模拟回复并分析讨论 |

## 数据留在哪里

| 数据 | 位置与生命周期 |
| --- | --- |
| 个人笔记、课程、计划和问答历史 | 连接本机服务后保存到 SQLite 的 `users` 表。浏览器提交工作区时带上 `expectedRevision`，版本冲突返回 HTTP 409。清除访客 Cookie 后，新身份无法访问原档案。 |
| 模拟练习 | SQLite 的 `study_groups` 表按访客保存最近 60 条消息及分析结果。独立的 `version` 用于拒绝迟到的旧分析。 |
| 真人讨论 | 浏览器用 `localStorage` 保存设备身份，同一浏览器配置下的同源标签页共享身份。好友、房间和消息只存在当前服务进程内。每个会话最多保留 80 条消息，消息满 24 小时过期，服务重启后这些记录丢失。 |
| 自定义伙伴与课表文件 | [伙伴图案](../public/pal-storage.js) 保存在浏览器本地，档案引用形象编号。课表由[浏览器解析](../public/schedule-parser.js)，确认选中的课程进入学习档案，原文件留在本机。 |

伙伴提问走 `/api/v1/assistant/ask`。在线模式下，服务端会将问题和匹配的原文片段交给模型，默认最多三条。没有匹配资料时也可以对话。真人讨论走另一条路径，发送聊天消息本身不会触发模型。

## 真人讨论如何进入复盘

1. 新发言默认不参与复盘。发言者可单条勾选，也可在当前会话批量授权或撤回自己的既有发言。之后的新消息仍默认不参与。
2. 发起人可在「总结与建议」中预览发言。确认后，浏览器向 `/api/v1/social` 提交 `review` 操作、房间编号、设备凭据及确认标记。接口拒绝客户端自填的发言正文。
3. 服务端在收到请求时重新校验成员资格，只选取发起人本次加入后可见、仍获授权的最近 24 条发言。至少两位不同的发言者须各有一条符合条件的消息。
4. 服务端以代号替换昵称，遮盖常见联系方式，每条最多保留 240 字。正文仍可能透露个人信息。撤回授权仅影响后续请求，已经发给模型的内容无法收回。
5. 只有配置 DeepSeek 时，真人复盘才调用在线模型。未配置、使用其他模型或模型回答无效时，页面显示本地规则整理。调用超限时接口返回 HTTP 429。
6. 讨论要点、待解问题和下一步建议只返回给发起人。点击「带回讨论」只填入草稿，仍需本人确认发送。

模拟练习走 `/api/v1/group`。小夏和阿远由本地规则生成回复，发起总结或分工时可使用模型分析练习记录。只有模拟练习提供分工卡片，点击「确认加入我的计划」才会保存本人的任务。

## 验证关键边界

在项目根目录运行 `npm test` 执行全部测试。若只修改讨论功能，可先运行以下测试。

```sh
node --test --test-concurrency=1 test/social.test.js test/social-review.test.js test/group.test.js
```

- [真人讨论](../test/social.test.js) 覆盖入群、退出后重新加入和消息可见范围。
- [复盘授权](../test/social-review.test.js) 覆盖授权撤回、拒绝伪造输入、模型接收范围和异常处理。
- [模拟练习](../test/group.test.js) 覆盖访客隔离、版本冲突与分工生成。
