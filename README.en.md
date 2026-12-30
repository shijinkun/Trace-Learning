# Trace · 芽迹

[简体中文](README.md) · English · [Local setup (Chinese)](docs/setup.md) · [Architecture (Chinese)](docs/architecture.md) · [Personal use license](LICENSE)

**What did we leave unresolved?** Trace helps you pick up where a study session ended. Ask Tuanzi, your study companion, to find a passage in your notes, or turn a disagreement into a question you can test. The interface is in Chinese.

## A discussion worth revisiting

> Why do passengers lean forward when a bus brakes?
>
> Is there a force pushing them forward? How could we tell?

Trace can keep that second idea as an **open question**. Open “总结与建议” to preview the messages approved for review. Tuanzi organizes the discussion into key points, open questions and suggestions. “带回讨论” puts the result in an editable draft. You decide what to send.

![A sample discussion about braking, followed by consent review, a summary and an editable reply](docs/media/discussion.gif)

**Messages are excluded by default.** At least two speakers must each approve a message. The server selects up to 24 recent approved messages visible to the requester, with a limit of 240 characters each. Only DeepSeek enables online reviews for live discussions. Aliases replace display names, but the text may still reveal identities. Withdrawing permission affects future requests only.

## Run locally

Use Node.js 24.x, version 24.14.0 or later in that series. Local mode needs no API key or npm install.

```sh
git clone https://github.com/shijinkun/Trace-Learning.git
cd Trace-Learning
node src/server.js
```

Open [http://127.0.0.1:5181/](http://127.0.0.1:5181/). To try a review yourself, open a regular window and a private window. In “学习小组 → 真人讨论”, create a group in one window and join it from the other. Send and approve a sample message in each window, then open “总结与建议”.

## Studying on your own

| Goal | Try this |
| --- | --- |
| Check a concept | Ask about a note and follow the references back to its text. With an online model, you can also chat without selecting any notes. |
| Practice active recall | Answer from memory, then check the original passage. |
| Rehearse a group assignment | Practice with two rule-based classmates. Confirm your own tasks before adding them to your plan. |
| Plan the week | Preview a timetable exported as XLSX, CSV, TSV or HTML before saving it. The browser parses the file locally. |
| Personalize Tuanzi | Crop your own picture and try on 50 accessories across five collections. |

<p align="center">
  <img src="docs/media/companion.gif" width="340" alt="Opening a mystery pack and trying a tiny flying saucer on Tuanzi">
</p>

## Development and data

- Trace uses browser JavaScript, a Node.js server and SQLite. Run `npm test` to execute the tests.
- Study records default to `data/trace.sqlite3`. Companion images stay in the browser. Friend connections and live conversations are held in server memory and disappear on restart. Each conversation retains up to 80 messages for at most 24 hours.
- For optional DeepSeek chat, copy [`.env.example`](.env.example) to `.env`, set your own key and model, then run `node --env-file=.env src/server.js`. For the alternative Duanyan adapter, see the [setup guide](docs/setup.md). Keep credentials out of the templates. Online requests may include questions, matching note excerpts or authorized discussion text and may incur charges.

## License

**Source available for personal, non-commercial use only.** You may study, run and privately modify Trace in an environment only you can access. Commercial use, redistribution of original or modified copies, and providing a service to others are prohibited, even if the service is free. You may share a link to the original repository.

See the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). Viewing and forking on GitHub remain subject to the [GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users).
