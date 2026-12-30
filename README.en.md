<p align="center">
  <img src="docs/media/trace-en.svg" width="100%" alt="Trace · AI study companion. Pick up where the discussion left off.">
</p>

<p align="center">
  <strong><a href="#run">Quick start</a></strong>&ensp;·&ensp;<a href="docs/setup.md">Setup</a>&ensp;·&ensp;<a href="docs/architecture.md">Code</a>&ensp;·&ensp;<a href="LICENSE">License</a>&ensp;·&ensp;<a href="README.md">中文</a>
</p>

<p align="center">
  <strong>Trace</strong> finds open questions in group discussions.<br>
  Check your notes, then explain it in your own words.
</p>

## <img src="docs/media/discuss.svg" width="30" height="30" align="absmiddle" alt=""> A question left open

> **“Why do passengers lean forward when a bus brakes?”**<br>“Is there a force pushing them forward? How could we test that?”

Tuanzi, your study companion, flagged the idea of a forward force as an **open question**. In “学习小组”, open “总结与建议” to check which messages the speakers approved. The review covers key points, unresolved questions and next steps.

![Two speakers discuss braking, review three approved messages and bring a suggestion back to the draft](docs/media/discussion.gif)

**Messages are excluded by default.** At least two speakers must each approve a message. “带回讨论” copies only the suggested next steps into a draft. You can edit the draft before sending it.

<details>
<summary>What reaches the model?</summary>

Live discussion reviews use an online model only when DeepSeek is configured. After you confirm, the server selects up to 24 recent approved messages visible to you, with a limit of 240 characters each. Aliases replace display names, but message text may still identify people. Withdrawing permission affects future requests only.

Other modes use local rules. See the [data flow guide](docs/architecture.md) for details.

</details>

## <img src="docs/media/notes.svg" width="30" height="30" align="absmiddle" alt=""> Studying on your own

- **Read with context.** Ask about a note and follow the citation back to the highlighted passage. With an online model, you can also chat without selecting a note.
- **Practice recall.** Generate a question from a note. Answer from memory, check the passage and schedule a review.
- **Plan the week.** Preview a timetable exported as XLSX, CSV, TSV or HTML before saving it. The browser parses the file locally.
- **Rehearse a group assignment.** Practice with two rule-based classmates. Confirm your own tasks before adding them to your plan.

### Dress up Tuanzi

Complete a new task, then slide the seal to the right to open a mystery pack. Try on **50 accessories from five collections**. You get a different one each time until you have them all.

![Tuanzi wears flowered antlers, a tiny whale, a flying saucer, a birthday cake and a graduation cap](docs/media/wardrobe.svg)

<details>
<summary>Watch Tuanzi try on a tiny flying saucer</summary>

<p align="center">
  <img src="docs/media/companion.gif" width="340" alt="Tearing the seal, opening the pack and trying on the new accessory">
</p>

You can also crop your own image to personalize Tuanzi. The image stays in the current browser.

</details>

<a name="run"></a>

## <img src="docs/media/start.svg" width="30" height="30" align="absmiddle" alt=""> Quick start

Use **Node.js 24.x**, version 24.14.0 or later in that series. Local mode works without API keys or an npm install. The interface and guides are in Chinese.

```sh
git clone https://github.com/shijinkun/Trace-Learning.git
cd Trace-Learning
node src/server.js
```

Open [Trace on your computer](http://127.0.0.1:5181/). To try a review yourself, open a regular window and a private window. In “学习小组 → 真人讨论”, create a group in one window and join it from the other. Send and approve a sample message in each, then open “总结与建议”.

<details>
<summary>Online models, storage and tests</summary>

- **Online chat.** Copy [`.env.example`](.env.example) to `.env`, set your own DeepSeek key and model, then run `node --env-file=.env src/server.js`. For Duanyan, see the [setup guide](docs/setup.md). Keep credentials out of the templates. Online requests may include questions, matching note excerpts or approved discussion text and may incur charges.
- **Storage.** Study records default to `data/trace.sqlite3`. Friend connections and live discussions stay in server memory and disappear on restart. Each conversation retains up to 80 messages for at most 24 hours.
- **Development.** Trace uses browser JavaScript, a Node.js server and SQLite. Run `npm test` to execute the tests. See the [architecture guide](docs/architecture.md) for the main modules.

</details>

---

**Source available for personal, non-commercial use only.** You may study, run and privately modify Trace in an environment only you can access. Commercial use, redistribution of original or modified copies, and providing a service to others are prohibited, even if the service is free.

[Personal use license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · Viewing and forking on GitHub remain subject to the [GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users).
