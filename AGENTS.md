# pi-acp (ACP adapter for pi-coding-agent)

This repository implements an **Agent Client Protocol (ACP)** adapter for **pi** (`@earendil-works/pi-coding-agent`) without modifying pi.

- ACP side: **JSON-RPC 2.0 over stdio** using `@agentclientprotocol/sdk` (TypeScript)
- Pi side: spawn `pi --mode rpc` and communicate via **newline-delimited JSON** over stdio

## Architecture (MVP)

### 1 ACP session ↔ 1 pi subprocess

Pi RPC mode is effectively single-session, so the adapter maps:

- `session/new` → spawn a dedicated `pi --mode rpc` process
- `session/prompt` → send `{type:"prompt"}` to that process and stream events back as `session/update`
- `session/cancel` → send `{type:"abort"}`

### ACP server wiring (modeled after opencode)

Use `@agentclientprotocol/sdk`:

- `ndJsonStream(input, output)` to speak ACP over stdio
- `new AgentSideConnection((conn) => new PiAcpAgent(conn, config), stream)`

## Implementation constraints / decisions

- Do **not** implement ACP client-side FS/terminal delegation in MVP. Pi already reads/writes and executes locally.
- Ignore `mcpServers` for MVP (accept in params, store in session state).
- Stream all pi assistant output as ACP `agent_message_chunk` initially.
- Tool events: map pi tool execution events to ACP `tool_call` / `tool_call_update` (as text content).

## Dev workflow (to be filled once scaffold exists)

- Install deps: `npm install`
- Run in dev: `npm run dev`
- Build: `npm run build`
- Smoke test (stdio): `npm run smoke`
- Lint: `npm run lint`
- Test: `npm run test`
- Integration test (installs a pinned pi from npm, needs network): `npm run test:integration`

## Manual testing notes

Once the adapter runs, it should behave like an ACP agent on stdio.

Quick sanity test (example):

```bashN
# Send initialize request via stdin (exact fields depend on ACP SDK version)
# echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":1}}' | node dist/index.js
```

For real validation, test with an ACP client (e.g. Zed external agent).

## Coding guidelines

- Keep ACP protocol handling in `src/acp/*`.
- Keep pi RPC subprocess logic in `src/pi-rpc/*`.
- Prefer small translation functions (pi event → ACP session/update) with unit tests.
- Be strict about streaming and process cleanup (handle exit, drain stdout/stderr, timeouts).
- Avoid producing unnecessary comments! Use comments sparingly to explain non-obvious decisions, not to narrate code.
- If possible, check upstream PRs (https://github.com/svkozak/pi-acp/pulls) to make sure the fix or feature you are being asked to implement is not already covered by an existing PR. If there is a PR that resolves the issue the user asks for, point them to it instead of reimplementing the fix or feature.
- Avoid using `any` in TypeScript; prefer explicit types and interfaces. Only use `any` when absolutely necessary (e.g. for untyped external data).

## Validation

- After making code edits, run formatting before finishing the task. Use `npm run format` when it is safe to format the whole worktree; otherwise use the narrowest safe formatter command for the files you touched.
- If formatting is skipped or fails, say so explicitly in the final response.

## Source control

- **DO NOT** commit unless explicitly asked!

## Client information

- Current ACP client is Zed

## References

- Local ACP repo with protocol documentation and specs: `~/Dev/learning/agent-client-protocol`
- Local Zed repo `~/Dev/learning/zed/zed`

## Fork divergence (timfel/pi-acp)

This worktree is a fork of upstream `svkozak/pi-acp`, kept to expose ACP features that [agent-shell](https://github.com/xenodium/agent-shell) (Emacs) needs, before they land upstream. Remotes: `origin` = fork (`timfel/pi-acp`, push here), `upstream` = `svkozak/pi-acp` (fetch only). `git log --oneline upstream/main..main` shows exactly what diverges; keep it small and merge `upstream/main` before each new fork change.

**Baseline:** rebased onto upstream main at `7c22b4d` (post v0.0.35, Dec 2026). The old pre-rebase history is on `backup/fork-pre-reset`.

### Merged from upstream PR refs (still open upstream)

Merged as real merge commits (`git fetch upstream pull/N/head:pr-N && git merge --no-ff pr-N`). When upstream merges one, merge upstream and **drop our copy** — do not re-resolve:

| Merge commit | Upstream PR                                        | Feature (why the fork needs it)                                                                                                                                                                                                                                                                                             |
| ------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bc09c2c`    | [#182](https://github.com/svkozak/pi-acp/pull/182) | `session/resume` (load without history replay); agent-shell prefers `resume` for session restore. Conflict resolved against upstream's `close`/`delete` capabilities + refactored replay loop                                                                                                                               |
| `7fcf775`    | [#171](https://github.com/svkozak/pi-acp/pull/171) | `session/fork` via `pi --fork`; **behavior to remember:** first `session/load` of a just-forked session attaches to the running process (`freshForks` in `agent.ts`). `fileCommands` arg dropped at resolution (upstream #194 removed it)                                                                                   |
| `6feb691`    | [#180](https://github.com/svkozak/pi-acp/pull/180) | pi extension dialogs (`select`/`confirm`/`input`/`editor`) as ACP form elicitation when the client advertises `elicitation.form`; falls back to the permission bridge. Resolved against upstream's `announced`/`withToolCallsHeldForDialog` refactor; fake `unstable_createElicitation` typed for upstream's `Client` tests |

### Custom fork commit (no upstream PR equivalent)

- `281c752` — **`_meta.piAcp.customType`** on forwarded custom-message chunks (`message_end`, `session.ts`); agent-shell restyles by custom type. Also carries the post-merge compile fixes for #182/#171/#180. Everything else from the old extension-slash-commands commit (`4cac981`) **landed upstream on its own**: command listing/expansion (`2a8434c`, `7995b5b`) and command-only turn settling (RPC `disposition === 'handled'`). Upstream gates display on `display: true`; the old fork forwarded unless `display === false` — revisit only if agent-shell misses messages.

### Landed upstream since the old fork — do NOT re-apply

- #176 steering (upstream also fixed steering into idle sessions), #137 tool-status/option-kinds, #170 usage cost, #190 git-install prepare script, #144 tool-call replay on load, #134 delta coalescing. Still open upstream and NOT merged: #166 (message ids on chunks).
- `session/push` (agent-shell experimental server-initiated prompt) — no upstream PR; implement only if it becomes needed.

### Rebasing onto moving upstream

1. `git fetch upstream && git merge upstream/main`
2. Hot-spot conflicts: `agentCapabilities` block in `agent.ts`, turn lifecycle in `session.ts` (`startTurn`/`runPrompt`/`settleTurn`), `handleExtensionUiRequest` + `message_end` (both #180 and `281c752` reach into them). Do not reintroduce `fileCommands`/`loadSlashCommands` — upstream #194 removed them.
3. After conflicts, re-check: steering-while-idle, usage after settle, elicitation fallback, resume not replaying history.
4. Validate before pushing: `npm run typecheck && npm run lint && npm run format && npm test && npm run build && npm run smoke`. Known env-only failure on Node 26+: `pi-rpc-stderr` (Node's DEP0205 warning leaks into captured stderr) — fails on plain upstream too, ignore.
5. Live advertising check: run the adapter, `session/new`, confirm `available_commands_update` lists extension commands and `initialize` reports `sessionCapabilities` `resume` + `fork`.
6. `git push --force-with-lease origin main`.
