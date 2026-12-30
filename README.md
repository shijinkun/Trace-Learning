<p align="center">
  <img src="docs/media/trace.svg" width="100%" alt="芽迹 Trace · AI 学习伙伴。陪你把没讲清的问题，再想一遍。">
</p>

<p align="center">
  <strong><a href="#run">本机运行</a></strong>&ensp;·&ensp;<a href="docs/setup.md">配置</a>&ensp;·&ensp;<a href="docs/architecture.md">架构</a>&ensp;·&ensp;<a href="LICENSE">许可</a>&ensp;·&ensp;<a href="README.en.md">English</a>
</p>

<p align="center">
  <strong>芽迹 Trace</strong> 帮你从讨论中找到复习重点。<br>
  对照笔记，再用自己的话把问题讲清楚。
</p>

## <img src="docs/media/discuss.svg" width="30" height="30" align="absmiddle" alt=""> 讨论结束了，还有个问题

> **「公交车刹车时，人为什么会向前倾？」**<br>「是不是有一股向前的力？我们怎么验证？」

在「学习小组」打开「总结与建议」，核对已授权的发言。团子整理了讨论要点，把「是否有向前的力」留作**待解问题**，并给出验证思路。

![从讨论刹车现象，到核对三条授权发言、生成复盘，再把建议带回输入框](docs/media/discussion.gif)

**发言默认不参与复盘**，至少需要两位发言者分别授权。「带回讨论」只把建议填入草稿，改好后由你发送。

<details>
<summary>哪些内容会发送给模型？</summary>

只有配置 DeepSeek 时，真人讨论复盘才会调用在线模型。确认后，服务端选取发起人可见、仍有授权的最近 24 条发言，每条最多 240 字。昵称会换成代号，正文仍可能透露身份。撤回授权只影响后续请求。

其他模式使用本地规则整理。[查看授权与数据处理细节](docs/architecture.md)

</details>

## <img src="docs/media/notes.svg" width="30" height="30" align="absmiddle" alt=""> 一个人的晚自习

- **读笔记**　点「问这份」，跟着引用回到高亮的原文。接入在线模型后，不选资料也能直接和团子聊。
- **练回忆**　点「用这份资料出题」，合上笔记作答。核对答案后，把还不熟的内容加入复习计划。
- **排课程**　导入教务系统导出的 XLSX、CSV、TSV 或 HTML 课表，在浏览器里预览后保存。
- **试分工**　和模拟同学小夏、阿远练习讨论，确认后把自己的任务加入计划。模拟回复由本地规则生成。

### 给团子换件装扮

完成一条新计划，去「伙伴衣橱」向右撕开盲盒。**5 个系列，50 款装扮，集齐前不重复。**

![五个系列的团子，分别戴着林间鹿角冠、喷泉蓝鲸、迷你飞碟、烛光蛋糕和毕业帽](docs/media/wardrobe.svg)

<details>
<summary>看团子试戴迷你飞碟</summary>

<p align="center">
  <img src="docs/media/companion.gif" width="340" alt="向右撕开盲盒封条，给团子试戴迷你飞碟">
</p>

也可以用自己的图片裁出伙伴形象，图案保存在当前浏览器中。

</details>

<a name="run"></a>

## <img src="docs/media/start.svg" width="30" height="30" align="absmiddle" alt=""> 本机运行

使用 **Node.js 24.x**（至少 24.14.0）。本地模式无需 API 密钥，也不用安装 npm 依赖。

```sh
git clone https://github.com/shijinkun/Trace-Learning.git
cd Trace-Learning
node src/server.js
```

打开 [伙伴主页](http://127.0.0.1:5181/)。要亲自体验复盘，用普通窗口和隐私窗口分别进入「学习小组 → 真人讨论」，自己操作两个身份，分别发送并授权一句示例发言。[跟着示例操作](docs/setup.md)

<details>
<summary>在线模型、数据保存和测试</summary>

- **在线问答**　按[配置指南](docs/setup.md)接入 DeepSeek 或书生端砚。请在本机副本中填写个人密钥，保留仓库中的空白模板。在线请求可能发送问题、相关笔记片段或获授权的讨论内容，并消耗个人额度。
- **数据保存**　个人学习记录默认保存在 `data/trace.sqlite3`。好友关系和真人讨论仅保存在服务进程内，重启即清空。每个会话最多保留 80 条消息，最长 24 小时。
- **开发测试**　原生 JavaScript 前端、Node.js 服务端和 SQLite。运行 `npm test` 执行测试。可从[代码与数据流](docs/architecture.md)了解各模块。

</details>

---

**源码公开，仅限个人非商业自用。** 允许在仅本人可访问的环境中学习、运行和私下修改。禁止商用、再分发原版或修改版，以及为他人搭建或提供服务，免费也不例外。

[个人自用许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md) · 保留 [GitHub 服务条款](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users)允许的站内查看和 Fork 权利。
