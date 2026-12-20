# pi-memory-forge

[![npm version](https://img.shields.io/npm/v/pi-memory-forge/beta)](https://www.npmjs.com/package/pi-memory-forge)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![pi extension](https://img.shields.io/badge/pi-extension-8A2BE2)](https://pi.dev)
[![node](https://img.shields.io/badge/node-%3E%3D22.18-339933)](https://nodejs.org)

A [pi](https://pi.dev) extension that gives the agent a **per-project memory**, modelled on Claude Code's auto-memory: pi remembers your preferences, corrections and project pitfalls from one session to the next.

The agent writes one small Markdown file per fact with pi's own `write`/`edit` tools and keeps a one-line-per-memory index, `MEMORY.md`. The extension injects that index into the system prompt. No dedicated tools, no search engine, no daily log, no bulshit.

## Install

```bash
pi install npm:pi-memory-forge@beta   # or: pi install git:github.com/psychobarge/pi-memory-forge
pi -e ./                           # try a local checkout
```

Restart pi or run `/reload` to activate.

## Use

The agent is prompted to save durable corrections and preferences on its own. Say "remember that…" to ask explicitly, and use `/memory` to verify what was saved. The next agent run starts with the latest index.

| Command | What it does |
|---|---|
| `/memory` | List records and flag missing files, duplicate index entries, unindexed records, or an overlong index. Open the folder, view `MEMORY.md`, or toggle memory and notifications for a trusted project. Checks never rewrite files. |

Turn on **memory notifications** to see successful record reads, writes, and edits, and index updates in Pi. Notifications show filenames, not contents. A read means Pi fetched the record, not that the model used it. Automatic index loading and shell commands don't trigger these notifications.

### How it works

- **Where:** `~/.pi/agent/projects/<project-slug>/memory/`. The slug is the project root with every non-alphanumeric character replaced by `-`. Inside git, the root is the main worktree, so sub-folders and linked worktrees share one memory; a submodule gets its own.
- **What a memory is:** one file per fact, with a `name`, a `description` and a type (`user`, `feedback`, `project`, `reference`) in its frontmatter, plus a one-line entry in `MEMORY.md`.
- **What is injected:** `MEMORY.md` only, as a `<memory>` section. Before each agent run, the extension checks whether the file changed and reloads it if needed, including after external edits. Only its first 200 lines or 25 KiB of index text are injected. An unreadable index produces a warning and is not injected.
- **Index lines carry the fact.** The agent checks the index and decides whether it needs to read a detail file. Write hooks that state the fact itself (`- [Indentation](indent.md) — tabs, never spaces`), not just the topic.
- **Size warning:** when a `write`/`edit` (or a `bash` command naming `MEMORY.md`) leaves `MEMORY.md` over the limit, the tool result tells the agent to shorten it.
- **Privacy:** memory is local plaintext. The index is sent to the model provider, and detail files enter model context when the agent reads them. The agent is told not to save credentials, secrets, or sensitive personal data; this isn't a content filter.
- **Also discouraged:** saving what the repo already records (code, git history, `AGENTS.md`), what only matters to the current conversation, or raw output from an external tool (save only a pointer and what you decided about it).

## Settings

Global: `~/.pi/agent/pi-memory-forge.json`. Per project (trusted projects only): `.pi/pi-memory-forge.json`.

```json
{
  "enabled": true,
  "notify": false,
  "memoryDir": "~/my-memories"
}
```

| Key | Meaning |
|---|---|
| `enabled` | Turn memory on or off. Default `true`. `/memory` toggles it in the project file |
| `notify` | Show memory file activity in interactive Pi. Default `false`. `/memory` toggles it in the project file; no activity notifications while memory is off |
| `memoryDir` | Replaces `~/.pi/agent/projects` as the base directory; the `<project-slug>/memory/` part is kept. **Global file only:** a project file cannot redirect memory |

`PI_MEMORY_FORGE_DISABLE=1` turns the extension off whatever the settings say; `/memory` cannot re-enable it while it is set. An unreadable settings file is ignored with a warning.

## Develop

```bash
npm install
npm test          # node --test, no build step: pi loads the TypeScript directly
npm run typecheck
```

The behaviour is specified in [specifications.md](specifications.md).

## Known limitations

- **Moving or renaming a repository gives it a new slug, so a new empty memory.** Nothing is migrated: move the old `memory/` folder by hand.
- **Two pi sessions on the same project share the same files;** the last write wins.
- **No automatic detail retrieval:** the model chooses which records to read. Save and recall decisions still depend on the model.
- **Project slugs can collide:** paths that differ only by characters translated to hyphens can share a memory folder.
- **No global memory:** global instructions stay in `~/.pi/agent/AGENTS.md`.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## My other pi extensions & tools

| Extension/tool | What it does | Install |
|---|---|---|
| [pi-spec-mode](https://github.com/psychobarge/pi-spec-mode) | Writes feature specs with the agent and keeps them true to the code | `pi install npm:pi-spec-mode` |
| [pi-web-tester](https://github.com/psychobarge/pi-web-tester) | Gives the agent a real browser to test web apps | `pi install git:github.com/psychobarge/pi-web-tester` |
| [pi-deepseek-peak](https://github.com/psychobarge/pi-deepseek-peak) | Shows DeepSeek peak-hour status and corrects session prices | `pi install npm:pi-deepseek-peak` |
| [pi-deepseek-vision](https://github.com/psychobarge/pi-deepseek-vision) | Gives DeepSeek vision through a local or remote vision LLM | `pi install npm:pi-deepseek-vision` |
| [pi-sessions](https://github.com/psychobarge/pi-sessions) | Terminal UI for browsing, previewing, resuming and managing Pi sessions | `pipx install pi-sessions-tui` |
| [pi-sandbox](https://github.com/psychobarge/pi-sandbox) | Runs pi in a Docker container on macOS that sees only the folders you allow, API keys hidden behind a proxy | `git clone` + `./install.sh` |
| [pi-sandbox-windows](https://github.com/psychobarge/pi-sandbox-windows) | The Windows version of pi-sandbox | `git clone` + `.\install.ps1` |

## License

MIT
