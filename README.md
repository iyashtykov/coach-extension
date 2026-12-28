# Coach extension example

A Codio extension that adds its own buttons to Virtual Coach. Each button shows a part of the [coachBot API](https://codio.github.io/client/codioIDE.coachBot.html), so you can copy the part you need from `index.js`.

To have errors to explain, use it in the [coachbot-errors](https://github.com/iyashtykov/coachbot-errors) assignment.

## Buttons

| Button | What it does | API |
|---|---|---|
| Explain the last error | explains the last failed code test; also opens from a tooltip | `codioIDE.onErrorState`, `showTooltip`, `hideTooltip`, `open` with `params`, `input` with default text, `write` as the user |
| Explain my code | explains the open files, then offers follow-up buttons | `getContext`, `ask` with `messages` and `preventMenu` |
| Ask about this page | answers a question about the guide page | `input`, `modelSettings` |
| What should I do next? | gives a hint from the chat history | `getHistory` |
| Quiz me on this page | makes a question with answer buttons | `ask` with `stream: false`, `showThinkingAnimation` |
| Chat elements (no LLM) | animation, streamed text, input, nested buttons, an error | `writeStream`, `showButton`, `showMenu` |
| LLM proxy | sends requests with the API keys of the organization | `getLlmProxyDetails`, `ask` with `proxy` |

For prompts stored in the organization (Prompt Management) see [ask-prompt](https://github.com/iyashtykov/ask-prompt).

## Install

1. Organization → Extensions → Add extension → `https://github.com/iyashtykov/coach-extension`, then activate it with the plug icon.
2. Course → Overview → assignment Settings → Virtual Coach: turn on **Coach extension**, save.
3. Reload the assignment and open the Coach.
4. For the "LLM proxy" button, enable OpenAI or Anthropic in the course LLMs tab.

After a change in `index.js` or `metadata.json` create a new GitHub release, then press **Check for Updates** in the organization extensions.

To try your changes without a release, use [development mode](https://docs.codio.com/instructors/setupcourses/custom-coach-extensions.html): only you see the extension then.

## metadata.json

- `user_type`: who gets the extension: `learner`, `instructor` or `all`.
- `component`: where it runs: `assignment` (started assignments), `assignment-author` (author's project) or `all` (both).

## Good to know

- **Error tooltip:** there is only one. If Error Augmentation is on in the assignment, the built-in tooltip replaces the one from the extension. Turn it off to see the extension's tooltip.
- **Leaving an input:** `input()` is rejected with `Cancelled` when the user presses "Show help topics". Without a `catch` the Coach prints "Error: Cancelled".
- **Order of messages:** `ask()` throws if `messages` do not start with `USER` or two messages in a row have the same role. The real history can have both, see `toDialogue`.
- **Errors in a callback:** the Coach prints them and shows the menu, but only if the callback awaits its promises.
- **Hidden requests:** `ask` with `stream: false` shows nothing in the chat, show the thinking animation yourself. The Coach menu does not come back by itself either.
- **LLM proxy key:** `getLlmProxyDetails` returns the real key. Do not print it.
- **OpenAI models:** `ask` with `proxy` does not work with GPT-5 and newer (`Unsupported parameter: 'max_tokens'`, checked on 2026-12-28).
