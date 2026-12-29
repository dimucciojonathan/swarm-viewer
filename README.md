# Swarm Viewer

Your Claude Code projects, sessions and subagents on one live globe. Click any of them to see the instructions it follows and who started it.

![Three globes of glowing dots, one per group of AI agents, with a note that it is an unofficial reconstruction](media/demo.jpg)

*This is the built-in demo (`--demo`), not a real user's globe. It's an unofficial reconstruction from [METR's public report](https://metr.org/blog/2026-12-22-anthropic-alignment-assessment/): the incidents and numbers are real, the layout and connections are illustrated. Not affiliated with METR or Anthropic. Your own globe shows your own projects.*

## Run it

```
npx github:dimucciojonathan/swarm-viewer
```

It opens in your browser. There's nothing to set up, and nothing else gets installed. You need Node 20 or newer and git.

**As a Claude Code skill**, so you can just say "show my agents as a globe":

```
git clone https://github.com/dimucciojonathan/swarm-viewer ~/.claude/skills/swarm-viewer
```

To try it without opening any of your chats, add `--demo` to the first command.

## What you see

- **Each project is a swarm.** Its sessions sit around it, and each session's subagents sit around that, including subagents started by other subagents.
- **It's live.** Prompts, answers, new subagents and finished ones move across the globe as they happen. When things are quiet it replays the last hour, clearly labelled.
- **Click anything** for the prompt that started it, who sent it (you, a script or another agent), its last step, and its CLAUDE.md or agent file.
- **Sessions waiting for you** pulse when Claude has asked a question or wants a plan approved.
- **New to Claude Code?** With 12 sessions or fewer, every step Claude took is drawn as its own small dot.

## Share a picture

"Share a picture" switches to an anonymous globe and shows you the exact PNG before you save it. Projects get made-up names, or labels you type. Chat titles, text, files, paths, models and dates are left out of the data the picture is drawn from. Nothing is uploaded.

The anonymous globe stays live, so you can use it for screen recordings. `--anonymous` starts in that view and turns the normal one off.

## Privacy

- It runs on 127.0.0.1 only, and refuses requests from other sites and other local pages.
- It makes no requests to the internet. There's no account, telemetry or update check.
- It never changes your chats or settings. It writes one small file, `~/.claude/swarm-viewer.names.json`, to remember the made-up names, and only once you open the anonymous view.
- It hides common kinds of keys, passwords and card numbers. That works on patterns, so it can miss some.
- To leave projects out, use `--hide my-project`, or save the list in `~/.claude/swarm-viewer.json`:

```json
{ "hide": ["my-project", "~/work/client"] }
```

The normal view shows your real chats. Anyone who can see your screen can read them, and so can other people logged in to the same computer while it's running.

## Limits

- Claude Code only, on the computer where it runs. Cloud sessions aren't included.
- It shows the last 30 days (change with `--days`), up to 400 sessions and 2,500 subagents. The page says when older ones are left out.
- It can't tell when Claude Code is waiting on a permission prompt, because that isn't in the chat files.
- It shows what happened, not costs, tokens or full transcripts.
- Tested only on a Mac, in Chrome, with Node 20.12 and Claude Code 2.1.285. Safari, Firefox, Linux and Windows are untested. Claude Code's chat files aren't a documented format, so an update could break this.

## Options

`--demo` `--hide <project>` `--anonymous` `--days <n>` `--port <n>` `--dir <folder>` `--no-open` `--help`

Tests: `npm test`. To remove the skill, delete `~/.claude/skills/swarm-viewer`.

MIT licence. Drawn with [three.js](https://threejs.org), which is included with its own [MIT licence](web/three/LICENSE.txt).
