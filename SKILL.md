---
name: swarm-viewer
description: Opens a live globe of the user's own Claude Code projects, sessions and subagents in their browser. Use when they ask to see or show their agents, sessions or swarm, "show my agents as a globe", or name Swarm Viewer.
---

# Swarm Viewer

Start it with the Bash tool, with `run_in_background: true`:

```
node "${CLAUDE_SKILL_DIR}/swarm-viewer.mjs"
```

It opens http://127.0.0.1:4816 in the browser by itself. Read the command's output once. If it printed that address, tell the user it's open, that clicking anything shows its instructions and who started it, and that it stops when this session ends. If it printed an error, show them the error.

Add an option only when they ask for it:

- `--demo`: a globe of a public report, with none of their chats
- `--hide <project>`: leave a project out (repeat for more)
- `--anonymous`: made-up names only, for screen recordings
- `--days <n>`: look further back than 30 days
- `--port <n>`: if the port is taken

To share a picture, they press "Share a picture" on the page. Don't make or send one for them.

Don't read their chat files yourself. The page does that, on their computer. It needs Node 20 or newer: if `node` is missing or older, say so and don't install anything without asking.
