# Research Learning

An opt-in LearnHarness 0.9.3 community plugin for moving from a prediction to a tested implementation. The seven-unit course is **From gradients to transformer research**. A separate conditional probability unit exercises the same system. The four follow-on tracks are outlines.

## Start on this fork

Community plugins run trusted code on your machine. Review the [source](https://github.com/vivandoshi08/learnharness/tree/research-learning/integration/plugins/research-learning) before installation. The command below opts into this plugin in a dedicated local profile. Native profiles are untouched. Node 26 and npm are required. No model, Docker or payment is needed to open Overview.

From the repository root on macOS or Linux, run:

```sh
npm ci
npm run plugins:setup
npm run build
npm --prefix plugins/research-learning run build
npm --prefix plugins/research-learning start
```

Visit http://localhost:3000/plugins/research-learning/today and leave the terminal running. Ctrl+C stops it. Later launches require only the last command. Set PORT to change the port. If the local code has changed, stop the app and export first. Run the last command with `-- --upgrade` to copy the previous dedicated profile into a local backup before replacing the installed bundle. Keep that backup private.

To add to an existing installation instead, use Settings → Community plugins. Enable community packages only if you trust them. With the app stopped, unzip the release into `<learning data>/plugins/research-learning/dist/`. The manifest belongs immediately inside dist. Restart, enable Research Learning, then open the sidebar entry. The host also exposes Research Learning, Journal and Assess as views. Standard Teach and Practice remain available.

## First session

In this project’s T3 chat say **“Continue my math-to-transformers lesson”**. Study there with your preferred tutor. Overview is a companion to that conversation. Read past questions and answers under Study notes. Search notes, switch tabs or follow a link in Graph view without changing your current lesson. Collapse the native sidebar for more reading space. Expand a skill to see independent checks, inspect a tutor observation to see the answer behind it, or check the review queue. The plugin does not read arbitrary chat history. See [the study guide](../../docs/research-learning/T3.md).

### Study notes and Obsidian

In T3 you can study any subject. Use one durable concept name for follow-up questions. The notebook groups attempts under that concept and connects related concepts across subjects. Only authored units have graded checks.

For local Markdown sync, run `npm --prefix plugins/research-learning run obsidian` from this fork after building. This writes a private vault and installs an optional, disabled plugin. The installer never starts Obsidian. The [vault guide](../../docs/research-learning/OBSIDIAN.md) covers controls, recovery, and the native desktop testing limitation. Use the in-memory `test:obsidian` command for verification.

### Optional self-study in the app

1. Open Exercises. Choose Loss and optimization on Today. Set 15 minutes. Continue through the three placement prompts without looking up the answers. Write a prediction and confidence if useful.
2. Open Progress and distinguish provisional placement from a demonstrated skill. Try Learn, request a hint if needed, then try a new Practice problem without one. Pause saves a detour. A direct answer ends just that item.
3. In Build, commit your plan and source. Code execution requires the [runner setup](https://github.com/vivandoshi08/learnharness/tree/research-learning/integration/tools/research-runner) and the separate Settings switch. It never falls back to running Python on your Mac. Use a different implementation for the transfer project.
4. Discover asks for competing accounts and a test before comparison. In Journal, open the fixed scaling experiment after freezing a prediction. That authored arithmetic experiment works without Docker. Describe a negative or inconclusive result honestly.
5. Take Assess when ready. Drafts autosave. Submit locks answers. Grade evaluates locally. Leave retires those questions. Return after at least 24 hours for a different family. Passing an early final does not waive missing evidence. Level 5 requires separate human-reviewed explanations.

## Scope and privacy

Local activities use authored material. Optional Socratic and Reconstruction sessions in the host picker use your configured provider and host settings. They may incur charges. The lesson transcript and native graph remain separate from certification. Viewing a graph node never earns credit. No whole-history analysis or background model inference occurs at installation.

Use Settings to suspend review, disable recommendations, opt into local source linking or export a checkpoint. Checkpoints contain personal responses, journal entries and code. Keep secrets out of all fields. Restore previews conflicts and treats external evidence as provisional. It cannot restore an in-progress exam or certify imported grades. For exact recovery, stop the app and copy the entire private data directory and matching dist to secure storage. Never put a populated profile under source control. Stop running checks before erasure. Erase is scoped to the active plugin profile. Separately retained exports, upgrade backups, native chats, Docker images and provider records are outside its scope.

To remove, export, disable the plugin and restart. Move its package out of the community directory with the host stopped and restart again. Ordinary sessions remain usable. Plugin-specific native chats remain readable but need the same plugin kinds to continue. To roll back, first try the previous bundle and matched data backup together in a separate profile. Never run two writers on one profile.

## Attribution

AGPL-3.0-only, based on [LearnHarness by Amos Blomqvist](https://github.com/amosblomqvist/learnharness). Original tutoring prompts draw on the teaching pattern in [Jane Street’s Socratic Tutor](https://github.com/janestreet/agent_skills/blob/45a7e47ad18b692e0df94df5619bc38b482f3d51/socratic-tutor/SKILL.md). No third-party skill text or learner records are bundled. Keep the license and offer corresponding source when distributing or providing network access to modified versions. See the fork’s docs/research-learning for verification and extension instructions.

## Controls and review

Use Alt/Option with the up and down arrows to move focus inside a study view. Space activates buttons. The host reserves Tab. Use Study commands for typed progress, resume, checkpoint and assistance commands. During a check you can type “just tell me” if help is available. Assess must be submitted or left first.

A requested coaching prompt in a guided task can stay local or use the configured Cheap model. Review the preview first. The selector sees an authored problem and a menu of questions. Its output can only select from that menu. You control a maximum of two requests per item. The allowance counts calls, not money. This cap does not control native chat.

Record self-evaluations separately from human rubric reviews. Reviewers enter their name and justification. This is an honor system. If you disagree with a verified result, record the objection and take a fresh independent check. A self-grade cannot erase a verified failure. After a critique, wait at least a day and submit a fresh revision to earn independent implementation credit.

## Study directly in T3

In this checkout, say **“Continue my math-to-transformers lesson”**. Read the [learning plan](../../plans/Math-to-Transformers.md) if you want the full path. Reply in plain language, dictate your reasoning or paste your own code. Say **“show progress”**, **“quiz me”**, **“give me a smaller case”** or **“save state”** when useful. The project instructions route study requests through [the local client](../../docs/research-learning/T3.md). No extra API key or running browser is required.

Overview follows new checkpoints automatically. While a check is active it hides the overview and shows status only. Exercises lets you answer in the app. Editors warn about concurrent changes. If a T3 check interrupts editing, copy the recovered text after the check before leaving the page. Journal keeps the discussion and separates hints from later feedback. These notes can guide teaching but grant no automatic grades. T3 receives the turns and study data it reads, subject to your chosen provider. Erasing the plugin profile leaves T3 transcripts, exports and backups alone.

Stop older launchers before upgrading from 0.1.0. Build the plugin and run `npm --prefix plugins/research-learning run -s study -- --upgrade </dev/null` from the repository root. This backs up a changed installation before upgrading. Use only the dedicated launcher to open its profile.

## Code and longer notes

T3 coding questions open a private Python file in VS Code on macOS. Save it and say **“check my code”**. Ask for **“a notepad”** to use Markdown. T3 provides a direct file link if VS Code is unavailable. Existing files are kept. The client reads saved text when asked and never executes a file directly. Only a requested isolated Build check can run a submission. Files under `.research-learning/notebooks` are independent of plugin export and erasure. They can contain private work.

## Math

Use `$x_i$` or `\(x_i\)` inline, and `$$...$$` or `\[...\]` for a separate equation. In Today, type math into Your reasoning to see a preview. Your original text stays editable. For graded numeric questions, enter the number in the answer box and put your LaTeX in Reasoning. Code, unsupported expressions and unfinished delimiters remain plain text. Long equations scroll horizontally. In T3, enable **Settings → Appearance → Render math** on each device.

### Concept references

Learner and the optional Obsidian vault show a reusable reading before personal observations and discussion history. The [T3 protocol](../../docs/research-learning/T3.md#write-a-concept-reference-as-you-teach) covers authoring and revising a reading for any subject. After an upgrade, keep the matching profile backup for rollback. Older releases cannot read the new reference fields.
