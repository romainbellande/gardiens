# Research: Game Master agent runtime

Ticket: [#6 Game Master agent runtime](https://github.com/romainbellande/gardiens/issues/6), part of the [#3 MVP spec map](https://github.com/romainbellande/gardiens/issues/3).
Researched 2026-12-13 against Anthropic's docs and published packages. Prices and model IDs change, so re-check them before building.

## Question

What should run the AI Game Master (GM), and what will one Round cost? The ticket compares two options on Bun + Hono:

- the **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk`);
- a **hand-rolled tool loop** over the Claude Messages API (`@anthropic-ai/sdk`).

It looks at custom tools (Lore read/list/search/create/edit, dice, Postgres game state), streaming the Narration, prompt caching, model choice, cost and latency per Round for 2–5 Players, and ways to keep a growing Lore within context.

## Short answer

- Both runtimes can do the job. The Agent SDK is Claude Code packaged as a library. It **spawns one `claude` subprocess per session**, keeps its state on local disk, and is built around filesystem and shell tools that Gardiens would turn off. A hand-rolled loop over `@anthropic-ai/sdk` runs inside the Hono process, officially supports Bun, and handles everything the GM needs with about a hundred lines of loop code, or with the SDK's beta `toolRunner`.
- Estimated cost per Round on **Claude Opus 5.5** with prompt caching: **≈ $0.17 with 2 Players** and **≈ $0.31 with 5 Players**. On Claude Sonnet 5.5 it is about half that; without caching, about three times as much. The worked example and its assumptions are below.
- Latency is limited by output tokens, not by input. Thinking and tool calls run before the first Narration token. Plan for a "the GM is resolving…" phase and measure time-to-first-Narration-token early.
- For Lore: put a stable, cached **index** of the Lore in the prompt, and give the GM **search** and **whole-file read** tools. Keep **rolling summaries** in Postgres or Lore, and rebuild a fresh context each Round instead of growing one long conversation.

---

## 1. The two runtimes

### 1.1 Claude Agent SDK (TypeScript)

What it is, from [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview): "the same tools, agent loop, and context management that power Claude Code, programmable in Python and TypeScript". It is "a library that runs the Claude Code binary". Built in: file read/write/edit, shell, web search, hooks, subagents, MCP, permissions, sessions, skills and memory.

**Process model.** From [Hosting the Agent SDK](https://code.claude.com/docs/en/agent-sdk/hosting):

- "When your code calls `query()`, the SDK spawns a separate `claude` CLI process and talks to it over stdio. That subprocess owns the shell, the working directory, and the JSONL session transcripts on local disk."
- "One agent session maps to one subprocess. Running N concurrent sessions takes N subprocesses."
- Suggested starting point: "1 GiB RAM, 5 GiB disk, and 1 CPU per agent", and "memory usage grows with session length".
- Session transcripts live on local disk and are lost on restart unless you configure a `SessionStore` adapter. To resume a session after a restart, the store "is required, … not optional".
- On a shared host, multi-tenant isolation needs `settingSources: []`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, a separate `CLAUDE_CONFIG_DIR` per tenant and an explicit `cwd`. Otherwise one tenant's `CLAUDE.md` or settings can leak into another tenant's session.
- Known limitations: "No top-level session timeout" (use `maxTurns`), "Memory growth over long sessions".

**Custom tools.** From [Give Claude custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools):

- Define each tool with `tool(name, description, zodShape, handler)` and wrap the tools in `createSdkMcpServer()`. The server "runs in-process inside your application, not as a separate process". Tools are named `mcp__{server}__{tool}`, for example `mcp__gm__roll_check`.
- `tools: []` removes every built-in, so "Claude can only use your MCP tools".
- "Tool search is on by default and defers SDK MCP tools." Claude first sees only tool names and loads a schema on demand. That can add a `ToolSearch` turn. Pass `alwaysLoad: true` to keep the schemas in the prompt.
- A tool that throws does not stop the loop. The exception message comes back to Claude as an error result. Return `isError: true` to control the message Claude reads.
- Set `readOnlyHint: true` on a tool to let Claude call it in parallel with other read-only tools.

**Streaming.** From [Stream responses in real-time](https://code.claude.com/docs/en/agent-sdk/streaming-output): with `includePartialMessages: true` the SDK yields `stream_event` messages that wrap raw Messages API events (`content_block_delta`/`text_delta`, `input_json_delta`). You forward these to clients yourself.

**System prompt and settings.** From the [TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript): when `systemPrompt` is unset you get a "minimal prompt". It also accepts a custom string, or the `claude_code` preset with `append`. `excludeDynamicSections` and a `SYSTEM_PROMPT_DYNAMIC_BOUNDARY` marker help prompt-cache reuse. `model`, `maxTurns`, `cwd`, `persistSession`, `resume`, `forkSession` and `sessionId` are all options.

**Auth and terms.** The SDK authenticates with an API key or cloud credentials. "Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products." Use is "governed by Anthropic's Commercial Terms of Service" ([overview](https://code.claude.com/docs/en/agent-sdk/overview)).

**Does it run on Bun?**

- The docs state "Node.js 18.14+ for the TypeScript SDK" ([hosting](https://code.claude.com/docs/en/agent-sdk/hosting#runtime-dependencies)). On npm, `@anthropic-ai/claude-agent-sdk@0.3.346` declares `engines: { node: '>=18.14.0' }`.
- Bun is handled in practice:
  - the `executable` option takes `'bun' | 'deno' | 'node'` ([TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript));
  - the docs have a "Compile to a single executable" section for `bun build --compile`, with an `extractFromBunfs()` helper (v0.3.144+);
  - the [changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md) has Bun-specific fixes, the latest in v0.3.333 (`getSubagentMessages` and `forkSession` on Bun).
- Since v0.2.113 the SDK "spawn[s] a native Claude Code binary (via a per-platform optional dependency) instead of bundled JavaScript". The agent itself therefore does not run in Bun. Bun only hosts the thin client that drives the binary. If an image build skips optional dependencies, the binary is missing.
- **Verdict:** usable from Bun. The documented requirement is Node, but Bun is a supported host in practice.

### 1.2 Hand-rolled loop over the Messages API (`@anthropic-ai/sdk`)

**Runtime.** `@anthropic-ai/sdk` (1.20.0 on npm) lists "Bun 1.0 or later" among its supported runtimes in its README. It is a plain HTTP client inside the Hono process: no subprocess and no local disk state.

**Tools.** Define tools as JSON Schema or Zod.

- Set `strict: true` to guarantee that inputs match the schema ([skill reference, Tool Use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)).
- When one response contains several `tool_use` blocks, run them concurrently and return all the `tool_result` blocks in one user message.
- Return failures as `tool_result` with `is_error: true`.
- On Claude Opus 5.5 and Sonnet 5.5, forced `tool_choice` (`any`/`tool`) returns a 400. Use `auto` plus prompt instructions, or structured outputs.

**Loop.** Two choices:

- a manual `while (stop_reason === "tool_use")` loop;
- the SDK's beta `client.beta.messages.toolRunner()` with `betaZodTool(...)`. The runner supports `stream: true` and per-turn hooks.

The manual loop gives full control: per-tool audit, gating Lore writes on GM-secret rules, and deciding when the Narration phase starts.

**Streaming.** `client.messages.stream()` emits `text` deltas, and `finalMessage()` returns the full message for checking `stop_reason`.

- For large tool inputs, such as a Lore file the GM writes, `eager_input_streaming: true` streams the input as it is generated. The client must then validate the parsed input against the schema itself ([Fine-grained tool streaming](https://platform.claude.com/docs/en/agents-and-tools/tool-use/fine-grained-tool-streaming)).
- Pipe the text deltas to Players through Hono's SSE streaming helper or a tRPC v11 subscription. That choice belongs to the Round prototype ticket.

**What you build yourself:** the loop (or use `toolRunner`), persisting the transcript, retries (the SDK already retries twice by default), a per-Round turn cap, and cost logging from `response.usage`.

**Beta helpers you can add as needed:** compaction (`compact-2026-01-12`), context editing (`clear_tool_uses_20250919`), the memory tool, and task budgets (`task-budgets-2026-03-13`). See [Compaction](https://platform.claude.com/docs/en/build-with-claude/compaction), [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing) and [Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool).

### 1.3 Side by side

| Concern | Agent SDK | Hand-rolled Messages API |
|---|---|---|
| Runs on Bun | Yes in practice (`executable: 'bun'`, Bun fixes in the changelog). The documented requirement is Node ≥ 18.14, and the agent runs as a native subprocess | Yes, officially (Bun ≥ 1.0) |
| Process model | 1 `claude` subprocess per session, about 1 GiB RAM each. Sessions on local disk unless `SessionStore` is configured | In-process HTTP calls. State goes wherever you put it (Postgres) |
| Custom tools | In-process MCP server (`tool()` + `createSdkMcpServer`). Built-ins removed with `tools: []` | Native `tools` array, `strict: true`, full control of execution |
| Built-in value for Gardiens | Low. File/Bash/Web tools would be disabled. Lore needs visibility rules and Author co-editing, so it needs custom tools anyway | n/a |
| Streaming Narration | `includePartialMessages` → raw stream events through the SDK | `messages.stream()` text deltas directly |
| Prompt caching | Automatic in Claude Code. Your control over breakpoints is indirect (prompt shape, `excludeDynamicSections`) | Explicit breakpoints and TTLs you place (see §3) |
| Context management | Built in (compaction, subagents, sessions, hooks) | Opt-in API betas (compaction, context editing, memory tool) |
| Multi-Campaign scale | N concurrent Campaigns means N subprocesses and the isolation setup above | Stateless workers. Concurrency is bounded by API rate limits |
| Lock-in and surface area | Tracks Claude Code releases (the binary version is pinned to the SDK version) | Small, stable client SDK |

A third option exists: **Managed Agents** (beta), where Anthropic hosts the loop and a sandbox, and billing adds $0.08 per session-hour of runtime ([Pricing](https://platform.claude.com/docs/en/about-claude/pricing#claude-managed-agents-pricing)). Gardiens' tools all touch our own Postgres and Lore store, so every call would still round-trip to our server. It adds a hosted dependency without removing any work. Noted only for completeness.

---

## 2. Model choice

From [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview) and [Pricing](https://platform.claude.com/docs/en/about-claude/pricing), checked 2026-12-13:

| Model | ID | Input / output $/MTok | 5-min cache write | Cache read | Latency (relative) | Notes |
|---|---|---|---|---|---|---|
| Claude Opus 5.5 | `claude-opus-5-5` | $4 / $20 | $5 | $0.20 (0.05×) | Moderate | Anthropic's default recommendation. Thinking is always on; default effort `medium` |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 | $2.50 | $0.10 (0.05×) | Fast | Default effort `high` |
| Claude Haiku 5.5 | `claude-haiku-5-5` | $0.10 / $0.50 (≤ 100k-token prompts) | $0.125 | $0.01 | Fastest | Prices go up 5× above 100k prompt tokens |
| Claude Fable 5.2 | `claude-fable-5-2` | $8 / $40 | $10 | $0.20 | Moderate | For "demanding reasoning and long-horizon agentic work" |

- All four have a 1M-token context window and 128K max output.
- The 1-hour cache write costs 2× the base input price.
- Fast mode runs Opus 5.5 at up to 2.5× output tokens/s for $8 / $40 per MTok.
- On the current tokenizer, 1M tokens is about 555k words ([Models overview](https://platform.claude.com/docs/en/about-claude/models/overview)).
- Opus 5.5 and Sonnet 5.5 cannot disable thinking. Effort is the control, and thinking tokens are billed as output.
- Defining tools adds a hidden tool-use system prompt of 286 tokens on Opus 5.5, Sonnet 5.5 and Haiku 5.5 ([Pricing → Tool use](https://platform.claude.com/docs/en/about-claude/pricing#tool-use-pricing)).
- Minimum cacheable prefix on these models is 512 tokens (skill reference). The GM prompt is far above that.

The GM writes long-form French Narration, follows a ruleset and keeps a world consistent. That is quality-sensitive creative and agentic work. Anthropic's advice is to start on Opus 5.5, then try lower effort or Sonnet 5.5 and "compare cost per completed task" ([Pricing → Cost optimization](https://platform.claude.com/docs/en/about-claude/pricing#cost-optimization-strategies)).

---

## 3. Prompt caching for a large, stable Lore context

Mechanics, from [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) and the claude-api skill reference:

- **Prefix match.** The prompt renders in the order `tools` → `system` → `messages`. Any byte change invalidates the cache from that point on. A timestamp, a reordered JSON key or a change to the tool list in the prefix silently drops the hit rate to zero.
- **Breakpoints and TTL.** Up to 4 breakpoints per request. The 5-minute TTL costs 1.25× to write and is refreshed free on every read. The 1-hour TTL costs 2× to write. Choose by the start-to-start gap between requests that share the prefix: under 5 minutes, use the 5-minute TTL; 5–60 minutes, use the 1-hour TTL; for Opus 5.5 a `max_tokens: 0` keep-alive is another option.
- **Parallel requests.** "A cache entry becomes readable only after the first response begins streaming." N parallel requests on a cold prefix all pay full price.
- **Watch it working.** `usage.cache_read_input_tokens` stays at zero when a silent invalidator is at work. The beta cache diagnostics feature names where the prefix diverged.

**A cache layout that fits Gardiens:**

1. `tools`: fixed, sorted definitions that never change mid-Campaign.
2. `system`, block A: GM persona, French style guide, the D&D 3.5 rules subset, output format for Narration and Choices. Gets an **explicit breakpoint**, 1h TTL if Rounds are more than ~4 minutes apart start-to-start.
3. `system`, block B: the Campaign's stable context (Lore index, party sheet summary, current arc summary). Gets an **explicit breakpoint**. It changes only when the index changes, so batch Author edits to Round boundaries.
4. `messages`: this Round's Actions, state snapshot and tool loop. **Automatic caching** (top-level `cache_control`) carries the tail forward between tool-loop iterations.

The Round timer matters. With a 3-minute timer plus about a minute of generation, Rounds start 4–5 minutes apart, right at the 5-minute TTL limit. Pick the TTL after the Round prototype fixes the timer.

---

## 4. Worked estimate: one Round with 2 and with 5 Players

### Assumptions

All of these need measuring.

- **Fresh context per Round.** Each Round is a new request chain: cached static prefix, then a rolling summary, then this Round's input. The transcript does not keep growing.
- **Static prefix S = 18k tokens, cached across Rounds.** About 6k for rules and style, 2.3k for tool schemas plus tool-use system prompt, about 10k for the Campaign index and summary.
- **Rolling recap H:** 6k tokens (2p) / 8k (5p). The previous Narration plus the GM's running notes, written to cache each Round.
- **Round input D:** 1.2k (2p) / 2.5k (5p). Actions at about 150 tokens per Player, plus each Character's state.
- **Tool loop: 4 model requests (2p) / 6 (5p).** Parallel tool calls are batched. Tool results total 3.7k (2p) / 7.6k (5p): Lore file reads of about 1.5k tokens each, dice rolls about 100 each, state reads and updates about 200 each.
- **Output, thinking included: 4.0k (2p) / 7.7k (5p).**
  - Thinking: 2k / 4k at effort `medium`.
  - Tool-call inputs: 0.6k / 1.2k.
  - Narration: 1.0k / 1.6k (about 500 / 800 French words at about 2 tokens per word).
  - Choices: 0.36k / 0.9k (3 per Player).
- **No cold start.** S is already warm from the previous Round. A cold write of S costs an extra $0.086 on Opus 5.5, once per session (5-min TTL) or once per hour (1-hour TTL).

The model is in a short script, reproduced here so the numbers can be rerun:

```text
request j context = S + H + D + Σ(outputs before j) + Σ(tool results before j)
reads:  S at j=0; S+H+D+everything up to j-1 at j≥1   (0.05× on Opus/Sonnet 5.5)
writes: H+D at j=0; (output_{j-1} + results_{j-1}) at j≥1   (1.25×, 5-min TTL)
```

### Results

| | 2 Players | 5 Players |
|---|---|---|
| Model requests | 4 | 6 |
| Context per request (tokens) | 25k → 31k | 29k → 42k |
| Cache reads / cache writes | 101.8k / 13.2k | 196.7k / 23.5k |
| Output tokens (incl. thinking) | 4.0k | 7.7k |
| **Opus 5.5, cached** | **$0.166** (input $0.086 + output $0.080) | **$0.311** (input $0.157 + output $0.154) |
| Opus 5.5, no caching | $0.54 | $1.03 |
| Sonnet 5.5, cached | $0.083 | $0.155 |
| Haiku 5.5, cached | $0.005 | $0.009 |
| Fable 5.2, cached | $0.31 | $0.58 |

Scaling these up on Opus 5.5 with caching:

- a 30-Round session costs about **$5 with 2 Players** and **about $9 with 5 Players**;
- at 20 Rounds an hour, about **$3.3/h** (2p) and **$6.2/h** (5p) per Campaign table.

Agent SDK overhead comes on top of these figures: its system prompt, a possible `ToolSearch` turn, and any built-ins left enabled. Measure it from the SDK's result usage before comparing the two runtimes on cost.

What moves the number:

- **Output dominates on Opus.** It is about half the cost, and thinking is about half of the output. Effort is the main dial: `low` cuts thinking and consolidates tool calls.
- **Caching cuts input cost by about 6×.** Without it, the Round costs about 3× as much.
- **The number of tool-loop iterations** multiplies the cache reads.
- **Loading all the Lore into the prompt** (§5, strategy F) adds about $0.02 per request for each 100k Lore tokens read from cache on Opus 5.5. Each time the Lore changes, the cache must be rewritten, at about $0.50 per 100k tokens.

### Latency

The docs give only relative latency (Opus 5.5 "Moderate", Sonnet 5.5 "Fast", Haiku 5.5 "Fastest") and no tokens-per-second figures. First-order model, from the claude-api skill's latency guide:

> task time = calls × time to first token + output tokens ÷ output speed + time outside the model

- For a Round, the GM's tools run in milliseconds (Postgres, local Lore), so output speed dominates.
- In the 2-Player case about 2.3k tokens are generated before the first Narration token: thinking plus tool calls across 3 requests. In the 5-Player case it is about 5.7k.
- At an assumed (not documented) 50 tokens/s, players would wait roughly **45 s (2p) to 2 min (5p) before the Narration starts**, then 20–30 s while it streams.

That is the biggest design risk this research found. Ways to bring it down:

- lower effort on the resolution phase;
- dice and state changes resolved by deterministic server code before the call, so the model only narrates;
- Sonnet 5.5;
- Opus 5.5 fast mode (up to 2.5× output speed at 2× price);
- showing the dice results as they happen while Players wait.

Measure time-to-first-Narration-token in the Round prototype before choosing between these.

---

## 5. Keeping a growing Lore within context

| Strategy | How | Pros | Cons for Gardiens |
|---|---|---|---|
| **A. Whole-file reads** | `read_lore(path)` returns the full markdown | Simple; the GM sees exact text, including secrets and frontmatter | Cost scales with file size. Results pile up within a Round, which a fresh context per Round contains |
| **B. Index in the cached prefix** | A generated `index` with path, title, one-line summary, tags and visibility, placed in system block B | The GM knows what exists without reading it; cheap on cache reads | Every Lore create or rename changes the index and rewrites the cache from that point. Regenerate it at Round boundaries |
| **C. Search tool** | `search_lore(query, kind?)` over Postgres full-text search (French dictionary) or trigram search, returning path plus snippet. Semantic search with pgvector later | Scales to large Campaign Lore; snippets are small | Recall depends on the query; the GM must know to search |
| **D. Summaries** | Frontmatter `summary` on each file; a rolling Campaign recap the GM updates at Round close; per-session recaps | Bounded context size; summaries double as Journal material | Summaries drift from the source. The GM must keep them up to date (a tool call each Round) |
| **E. API context features** | Compaction (beta) summarizes a long conversation server-side; context editing (beta) clears old tool results; the memory tool (`memory_20250818`) is Claude-native file CRUD under `/memories` | Native and tested by Anthropic. The memory tool's command set (view/create/str_replace/insert/delete/rename) is close to the Lore tool set | Only matter if one conversation spans many Rounds. The memory tool adds its own instruction ("ALWAYS VIEW YOUR MEMORY DIRECTORY…") and has no concept of Journal visibility or GM secrets |
| **F. Load everything** | Put all Campaign Lore in the cached prefix while it is small, since the window is 1M tokens | No retrieval misses; very simple | Cost scales with Lore size on every request. Every Author or GM edit invalidates the cache. Live co-editing makes this unstable past a small Lore |
| **G. Librarian subagent** | A cheap model (Haiku 5.5) picks and condenses the relevant Lore for this Round before the GM call | Keeps the main context small | Adds a call and latency. A second model means a separate cache |

Order of adoption that follows from these trade-offs:

1. Start with **B + A + C + D**: a cached index, read and search tools, and a rolling recap, with a fresh context each Round.
2. Allow **F** only while the Campaign Lore is under a set size.
3. Keep **E** and **G** for later, once a single Round's tool loop gets long or Lore grows past what an index can summarize.

---

## Leaning (not a decision)

**Leaning: a hand-rolled tool loop over the Messages API (`@anthropic-ai/sdk`) on Claude Opus 5.5, inside the Hono server.**

- Use explicit cache breakpoints (rules, then Campaign index and summary, then Round tail).
- Use custom `strict` tools for Lore, dice and state.
- Rebuild a fresh context each Round with a rolling recap.
- Stream Narration text deltas to Players.

Why:

- Gardiens needs none of the Agent SDK's built-in filesystem, shell or web tools, and would have to disable them.
- The SDK's subprocess-per-session model, roughly 1 GiB per session and local-disk transcripts add operating and multi-tenant work for no gain.
- The Messages API client officially supports Bun, keeps game state in Postgres where it belongs, and gives direct control over caching and over the resolve-then-narrate split that latency calls for.
- Try Sonnet 5.5 and lower effort against the same eval before settling on Opus.

The final choice, and the latency budget per Round, belong to the later grilling ticket.

## Sources

- Claude Agent SDK: [overview](https://code.claude.com/docs/en/agent-sdk/overview), [TypeScript reference](https://code.claude.com/docs/en/agent-sdk/typescript), [hosting](https://code.claude.com/docs/en/agent-sdk/hosting), [custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools), [streaming output](https://code.claude.com/docs/en/agent-sdk/streaming-output), [changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/CHANGELOG.md). npm metadata for `@anthropic-ai/claude-agent-sdk@0.3.346`.
- Messages API: [pricing](https://platform.claude.com/docs/en/about-claude/pricing), [models overview](https://platform.claude.com/docs/en/about-claude/models/overview), [prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), [tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview), [streaming](https://platform.claude.com/docs/en/build-with-claude/streaming), [fine-grained tool streaming](https://platform.claude.com/docs/en/agents-and-tools/tool-use/fine-grained-tool-streaming), [memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool), [compaction](https://platform.claude.com/docs/en/build-with-claude/compaction), [context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing). README of `@anthropic-ai/sdk@1.20.0` (supported runtimes).
- The claude-api skill reference (cached 2026-11-03) for the caching minimums, the TTL guidance and the latency equation. These were not re-verified against live docs where they are marked so above.
