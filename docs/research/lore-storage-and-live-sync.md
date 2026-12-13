# Lore storage and live sync options

Research for [#5](https://github.com/romainbellande/gardiens/issues/5), a child of the wayfinder map [#3](https://github.com/romainbellande/gardiens/issues/3). Researched 2026-12-13.

This note covers facts and trade-offs only. The choice belongs to the grilling ticket that #5 blocks ([#8](https://github.com/romainbellande/gardiens/issues/8)).

## Question

What are the viable ways to store markdown **Lore** on the server so that the **Game Master** (GM, a server-side agent) and several human **Authors** in a browser editor can read and write it live, with a **Campaign** starting as a copy of a **World** and changes later **promoted** back?

The ticket asks for four options:

1. plain files on disk, a file watcher and a websocket push;
2. a git repository per World/Campaign;
3. markdown stored in Postgres and exposed as virtual files;
4. a CRDT (Yjs) document per file, serialized to markdown.

They are compared on five criteria: concurrent GM-vs-Author edits, history and undo, copy-and-promote cost, fit with Bun + Hono + Postgres, and library maturity.

## Short answer

- **The four options do two different jobs.** Options 1–3 decide where the markdown lives and how its history is kept. Only a CRDT (option 4) settles the hard part of the question: an Author typing in a paragraph while the GM rewrites the same document. Without one, the store needs locks, last-writer-wins, or a 3-way merge with conflicts that a human resolves. So the real design space is "a CRDT live layer, or none", combined with one of the stores.
- **Yjs + Hocuspocus is the only mature live layer that already fits the stack.** Hocuspocus 4 runs on Bun through crossws. It persists the Yjs binary to any database (a Postgres `bytea` column works). Its `openDirectConnection` lets server code (the GM) edit a document and have the change synced to connected editors. A probe in this research confirmed that last part on Bun.
- **The GM must write as a diff, not as a whole-file replace.** In a probe, a naive "delete everything and insert the new text" turned a concurrent Author edit into a misplaced fragment. Applying a character diff (e.g. `fast-diff`) kept the Author's edit where they typed it.
- **Yjs gives a cheap Campaign fork and a mechanical Promotion, but no conflict surfacing.** Copying the World's Yjs state into a new doc creates a fork that shares history. Promotion is "apply the Campaign's updates since the fork", and it merged cleanly even after the World changed. Divergent edits to the same sentence are silently interleaved ("Bruno Lenoir le Borgne"), never flagged. A Promotion review step has to diff the markdown text itself.
- **Git gives the best history, revert and Promotion-review model, but nothing live.** isomorphic-git ran on Bun in a probe. Branch per Campaign, diff3 merge, and git-style conflict markers all work. It has no `revert` or `rebase` command. nodegit is archived. Git would sit beside Postgres as a second store.
- **Postgres rows are the best fit with game state, but give the weakest live editing.** Lore writes can share a transaction with a Round's HP and stat changes. LISTEN/NOTIFY can push "document changed" signals (payload under 8000 bytes). Concurrency is whole-document optimistic locking unless a 3-way merge is added.
- **Plain files plus a watcher is the weakest option.** It has no merge, no history and `fs.watch` caveats. It also keeps Lore outside the database that holds everything else.

**Leaning (not a decision):** Yjs as the live layer (Hocuspocus, a `Y.Text` per Lore document, CodeMirror 6 via `y-codemirror.next`), persisted in Postgres. Alongside it, keep a materialized markdown `text` column for the GM, the Journal and search, plus an app-level revisions table for history and Promotion review. Git is worth keeping in mind as the history and Promotion store only if Authors need branch/merge semantics beyond what a revisions table gives.

## Terms and assumptions

- **Lore document**: one markdown file (place, NPC, story arc…). The GM reads, edits and creates them while resolving Rounds. Authors co-edit them live in the in-app editor.
- **World Lore** is the template. **Campaign Lore** starts as a copy of a World's Lore. **Promotion** moves selected Campaign Lore changes back into the World.
- Game state (stats, HP, inventory, Round records) is in Postgres (Drizzle; the scaffold uses `drizzle-orm/node-postgres` with `pg`, see `packages/db/src/index.ts`).
- The repo pins `bun@1.4.5`. Probes in this note ran on Bun 1.3.14, the version installed locally.

## Option 1 — Plain files on disk, file watcher, websocket push

**How it would work.** Each World and Campaign is a directory of `.md` files. The GM writes files with `node:fs`. A recursive `fs.watch` notices changes and pushes them to browsers over Bun's native WebSocket pub/sub.

**Concurrent GM-vs-Author edits.** No merge at all. Each save replaces the whole file. If an Author's editor saves after the GM wrote, the GM's edit is lost, and the reverse also holds. Fixing this means adding locks ("the GM holds the pen during a Round"), or a 3-way merge such as `node-diff3`, or a CRDT on top, at which point the files are only a serialization.

**Watcher caveats.** Bun implements `fs.watch` from `node:fs` (no Bun-specific watcher). Watching is shallow unless you pass `recursive: true` ([Bun guide](https://bun.sh/guides/read-file/watch)). Node documents that `fs.watch` "is not 100% consistent across platforms, and is unavailable in some situations", that the `filename` "is not always guaranteed to be provided", and that on Linux it uses `inotify(7)` ([Node fs.watch](https://nodejs.org/api/fs.html#fswatchfilename-options-listener)). A watcher is only needed to notice writes from outside the server. Since both the GM and the editor write through the server, the server can broadcast directly and skip the watcher.

**History and undo.** None. Undo exists only in each editor's local buffer.

**Copy and promote.** Copy is `cp -r`: cheap, O(files). Promotion has no base to diff against unless the fork-time World copy is kept. With it, Promotion is a per-file 3-way merge (`node-diff3`'s `diff3Merge` returns alternating "ok"/"conflict" blocks and can emit git-style markers, [node-diff3](https://github.com/bhousel/node-diff3)).

**Fit.** Bun's `ServerWebSocket` has native topic pub/sub (`ws.subscribe`, `server.publish`, [Bun WebSockets](https://bun.sh/docs/api/websockets)). Hono exposes `upgradeWebSocket` with a Bun `websocket` export ([Hono WebSocket helper](https://hono.dev/docs/helpers/websocket)). But Lore sits outside Postgres: it needs a persistent volume, separate backups, a single server instance (or shared storage), and no transactions with game state.

**Maturity.** Platform APIs only. Everything hard (merge, history) would be custom code.

## Option 2 — A git repository per World, a branch per Campaign

**How it would work.** One repo per World. The World's main branch is World Lore. A Campaign is a branch (or clone) created from it. The GM commits after each Round. Authors' saves become commits. Promotion is a merge or cherry-pick from the Campaign branch into the World branch.

**Libraries usable from Bun.**

| Library | What it is | Status |
|---|---|---|
| `isomorphic-git` 1.45.10 (npm, 2026-12-12) | Pure JS git; any `fs` with a `promises` API ([fs docs](https://isomorphic-git.org/docs/en/fs)) | Active; "maintained by two volunteers", a release after every merged PR ([README](https://github.com/isomorphic-git/isomorphic-git)) |
| `simple-git` 4.3.0 (npm, 2026-12-08) | Wraps the `git` binary; "Requires git to be installed" ([README](https://github.com/steveukx/git-js)) | Active. Bun's `node:child_process` is 🟡 partial, but the listed gaps are IPC-related ([Bun Node compat](https://bun.sh/docs/runtime/nodejs-apis)) |
| `nodegit` 0.27.0 (npm, 2020-07-28) | Native libgit2 binding | "NodeGit is no longer maintained"; archived Dec 2, 2026 ([repo](https://github.com/nodegit/nodegit)) — not viable |

**isomorphic-git specifics.** It has `init`, `commit`, `branch`, `checkout`, `merge`, `log`, `readBlob`, `walk`, `cherryPick`, `abortMerge` and `findMergeBase`. It has no `revert`, `rebase` or `worktree` ([command list](https://isomorphic-git.org/docs/en/alphabetic)). The merge uses diff3. By default, a conflicting merge "will not update the worktree or index". With `abortOnConflict: false`, it writes conflict markers and throws `MergeConflictError`. There is no `merge --continue` (you commit with explicit parents). A custom `mergeDriver({ branches, contents, path })` can resolve conflicts. It "doesn't yet implement the recursive merge strategy" ([merge](https://isomorphic-git.org/docs/en/merge), [mergeDriver](https://isomorphic-git.org/docs/en/mergeDriver)).

**Probe (Bun 1.3.14, isomorphic-git 1.45.10).** A Campaign branch edited one line while the World branch edited the title. `merge` produced a clean merge commit with both changes. When both branches edited the same sentence ("Bruno Lenoir" vs "Bruno le Borgne"), `merge` threw `MergeConflictError`. With `abortOnConflict: false`, the file held standard `<<<<<<< world / ======= / >>>>>>> campaign-1` markers.

**Concurrent GM-vs-Author edits.** Git is not a live sync mechanism. Commits are snapshots of whole files, so typing in a browser still needs a live layer (locks, or a CRDT whose state is committed periodically). Concurrent commits become a merge at best, a conflict at worst.

**History and undo.** The best of the four: a per-commit log with authors (GM vs a named Author), diffs between any two versions, and "revert the GM's Round 12 edits" as a reverse-patch commit. isomorphic-git has no `revert`, so you read the old blobs and commit them back.

**Copy and promote.** Copy is O(1) (a branch). Promotion is a merge or cherry-pick with real conflict detection and a reviewable diff. Promoting only some changes means cherry-picking commits or doing per-file checkouts.

**Fit.** It is a second store beside Postgres: a repo on a persistent volume, separate backup, no transaction with game state. A secret-bearing Lore file and the Journal's player-visible subset still need indexing elsewhere. The isomorphic-git README warns that LightningFS "may apply file operations out of order, which can lead to repository corruption if the process crashes". That applies to the browser fs, not to `node:fs` on the server.

**Maturity.** isomorphic-git is mature (8.4k stars, since 2017) but volunteer-maintained. simple-git is mature and depends on a system `git`.

## Option 3 — Markdown in Postgres, exposed as virtual files

**How it would work.** A `lore_document` row holds `(scope: world|campaign, scope_id, path, content text, version int)`, plus a `lore_revision` table. The GM gets a tool API that looks like a file system (`list`, `read(path)`, `write(path, content, baseVersion)`). The editor loads and saves through tRPC. A save does `UPDATE … WHERE version = $base` (optimistic concurrency) and fires `NOTIFY lore_changed, '<doc id>'` so other server processes push the change to browsers.

**Concurrent GM-vs-Author edits.** Whole-document optimistic locking: the second writer gets a version conflict. The server can then 3-way merge (`node-diff3`, base = the revision both started from). Conflicts it cannot merge go back to a human. That rules out a GM conflict mid-Round with nobody to resolve it. Live keystroke-level co-editing is not possible without a CRDT on top.

**Change push.** NOTIFY payloads "must be shorter than 8000 bytes", so send ids, not content. Notifications inside a transaction "are not delivered until and unless the transaction is committed". Messages from different transactions arrive in commit order ([NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html)). Both drivers support it: `pg` `client.on('notification')` on a dedicated `Client` ([node-postgres](https://node-postgres.com/apis/client)), and Bun's built-in SQL lists "PostgreSQL LISTEN / NOTIFY" ([Bun SQL](https://bun.sh/docs/api/sql)). On a single server instance, an in-process broadcast is enough and NOTIFY only matters once there are several instances.

**History and undo.** Whatever the revisions table stores: full text per revision (simple, larger) or diffs. Reverting a GM edit means writing an old revision back as a new revision. Per-Author undo exists only inside each editor buffer.

**Copy and promote.** Copy is `INSERT … SELECT` of the World's rows, or copy-on-write (a Campaign row exists only once a document diverges, and reads fall back to the World row). Promotion is a 3-way merge per document with the fork-time World revision as the base, so record that revision id at fork time.

**Fit.** The best of the four. Drizzle supports `text` and `bytea` natively ([Drizzle pg types](https://orm.drizzle.team/docs/column-types/pg)). Lore writes can share a transaction with the Round's game-state writes. Access control (GM secrets, the Journal) is ordinary SQL. There is one backup.

**Maturity.** Postgres, `pg` and Drizzle are mature. The merge logic is custom code built on `node-diff3` (4.0.0, 2026-11-13).

## Option 4 — A Yjs document per Lore file, serialized to markdown

**How it would work.** Each Lore document is a `Y.Doc` holding one `Y.Text` with the raw markdown. Browsers edit it with CodeMirror 6 + `y-codemirror.next`. A Hocuspocus server inside the Bun process syncs documents over WebSocket and persists the Yjs binary to Postgres. The GM edits via `openDirectConnection`. The server keeps a materialized `text` column (from `ytext.toString()`) for the GM's reads, search and the Journal.

### Concurrency

Yjs updates "are commutative, associative, and idempotent", so they can be applied "in any order and multiple times" ([document updates](https://docs.yjs.dev/api/document-updates)). Concurrent inserts at the same position are ordered deterministically by the YATA integration rules (origin, right origin, then client id, in `Item#integrate`, [INTERNALS.md](https://github.com/yjs/yjs/blob/main/INTERNALS.md)).

**Probe — the GM writes while an Author types mid-sentence** (Bun 1.3.14, yjs 13.6.33). The base text was `Il sert du vin.` The Author typed `bon ` before `vin`. At the same time, the GM produced `Il sert du vin et de la bière.`

| GM write strategy | Merged result |
|---|---|
| Naive: `delete(0, length)` + `insert(0, newText)` | `"bon Le tavernier s'appelle Bruno.\nIl sert du vin et de la bière.\n"` — the Author's edit lands in the wrong place |
| Diff: apply `fast-diff(old, new)` as `insert`/`delete` ops | `"Le tavernier s'appelle Bruno.\nIl sert du bon vin et de la bière.\n"` — both edits kept where they were made |

So the GM layer must turn "here is the new file" into minimal edits. `fast-diff` (1.3.0) or `diff-match-patch` both work. `Y.Text` also has `applyDelta`/`toDelta` ([Y.Text](https://docs.yjs.dev/api/shared-types/y.text)).

### History and undo

- **Per-user undo.** `Y.UndoManager` tracks only transactions whose origin is in `trackedOrigins`. Untagged local changes are tracked by default, so GM writes must carry an origin ([UndoManager](https://docs.yjs.dev/api/undo-manager)). `y-codemirror.next` gives "each client … its own undo-/redo-history" ([y-codemirror.next](https://github.com/yjs/y-codemirror.next)). **Probe:** an Author-origin edit followed by a GM-origin edit; `undo()` removed only the Author's text and kept the GM's.
- **Version history.** `doc.gc = false` keeps deleted content "to restore old content" ([Y.Doc](https://docs.yjs.dev/api/y.doc)). In Yjs v13 that means `Y.snapshot` / `createDocFromSnapshot`. In v14 (beta) that API is deprecated in favour of `ContentIds` and an attribution `Renderer`, and restoring from a snapshot "is possible … but not recommended" ([INTERNALS.md](https://github.com/yjs/yjs/blob/main/INTERNALS.md)). In practice, a readable history ("what did the GM change in Round 12, revert it") is easier as app-level revisions: store the markdown text at Round boundaries and on Author save points, and diff those.
- **Size.** Text CRDTs "only grow in size". Tombstones cannot be collected while order must be kept ([Yjs README](https://github.com/yjs/yjs)). `gc: false` makes this worse.

### Copy and promote

**Probe — fork and promote.** `Y.applyUpdate(campaign, Y.encodeStateAsUpdate(world))` creates a Campaign doc that shares the World's history. After the World got an Author edit and the Campaign got a GM edit, `Y.applyUpdate(world, Y.encodeStateAsUpdate(campaign, Y.encodeStateVector(world)))` merged both. The promotion delta was 39 bytes, against 93 bytes for the full Campaign state.

- **Cheap and mechanical**, but **all-or-nothing per document**: every Campaign change since the fork comes along. Promoting some edits but not others needs a text-level diff/patch instead.
- **No conflict detection.** When both sides rewrote the same name, Promotion produced `"Le tavernier s'appelle Bruno Lenoir le Borgne."`. Yjs never reports a conflict, so the Promotion review UI must diff the markdown text and let the Author edit the result.
- **The fork must share history.** Creating the Campaign by inserting the World's text into a fresh `Y.Doc` breaks this: Promotion would then duplicate content. Hocuspocus warns about the same thing for persistence ("do not create a new Ydoc, as doing so would lead to a new history (and duplicated content)", [Database extension](https://tiptap.dev/docs/hocuspocus/server/extensions/database)).
- Each Campaign doc carries the World's full history up to the fork (size).

### Fit with Bun + Hono + Postgres

- **Server: Hocuspocus 4** (`@hocuspocus/server` 4.10.0, 2026-12-07, MIT, by Tiptap). Hocuspocus 4 "runs on Bun, Deno, Cloudflare Workers, and Node" via crossws ([v4 release notes](https://tiptap.dev/blog/release-notes/hocuspocus-4-stable-release)). The documented Bun pattern is `Bun.serve({ websocket: ws.websocket, fetch })` with a crossws Bun adapter that calls `hocuspocus.handleConnection` ([examples](https://tiptap.dev/docs/hocuspocus/server/examples), [crossws Bun](https://crossws.h3.dev/adapters/bun)). The Hono example is Node-only (`@hono/node-ws`). With Hono on Bun, upgrade requests for the collab path would go to crossws before `app.fetch`. No official Hono-on-Bun example exists, so this is unverified.
- **Persistence.** The Database extension takes `fetch({ documentName }) → Uint8Array | null` and `store({ documentName, state })`, which maps to a Drizzle `bytea` column. Stores are debounced. Defaults in the 4.10.0 dist are `debounce: 2e3` and `maxDebounce: 1e4` ms. A failing `onStoreDocument` keeps the doc in memory and retries ([hooks](https://tiptap.dev/docs/hocuspocus/server/hooks)).
- **GM edits.** `openDirectConnection(name)` then `transact(doc => …)` edits "while keeping hooks and syncing running". Since v4, "store hooks fire on every document change, not just WebSocket-originated ones" ([v4 release notes](https://tiptap.dev/blog/release-notes/hocuspocus-4-stable-release)). **Probe:** on Bun 1.3.14, a direct-connection edit triggered `onStoreDocument` with the new content.
- **Auth.** `onAuthenticate` can reject a connection, and `connection.readOnly = true` stops a client's changes from syncing ([hooks](https://tiptap.dev/docs/hocuspocus/server/hooks)). This could fit Better-Auth sessions and Authors-only write access. Players never connect to Lore docs; they read the Journal through tRPC.
- **Scaling.** The Redis extension syncs across instances but "does not persist data" ([Redis](https://tiptap.dev/docs/hocuspocus/server/extensions/redis)). One instance is enough for an MVP.
- **The alternative, `@y/websocket-server`**, describes itself as "a development server or … a starting point" and points to Hocuspocus for production persistence ([y-websocket-server](https://github.com/yjs/y-websocket-server)).

### Editor binding: where markdown stays canonical

| Binding | Shared type | Markdown is… | Notes |
|---|---|---|---|
| CodeMirror 6 + `y-codemirror.next` 0.3.6 | `Y.Text` | the document itself | Remote cursors and per-client undo as plugins. `@codemirror/lang-markdown` gives GFM highlighting ([lang-markdown](https://github.com/codemirror/lang-markdown)). The repo's `main` targets the Yjs v14 `@y/codemirror` package, but "most users should continue to use the stable y-codemirror.next package with Yjs v13" ([README](https://github.com/yjs/y-codemirror.next)) |
| Tiptap + Collaboration | `Y.XmlFragment` (ProseMirror tree) | a serialization | `@tiptap/markdown` is "an early release and can be subject to change". Comments are unsupported, and table cells allow one child node ([Tiptap markdown](https://tiptap.dev/docs/editor/markdown), [Collaboration](https://tiptap.dev/docs/editor/extensions/functionality/collaboration)) |
| BlockNote | Yjs block tree | a serialization | Markdown import is "considered 'lossy'" ([BlockNote](https://www.blocknotejs.org/docs/features/import/markdown)) |

With a rich-text binding, the GM would have to edit a ProseMirror tree (or round-trip through markdown), and frontmatter and unusual markdown are at risk. With `Y.Text`, the GM, the editor and storage all see the same markdown string. The cost is a source-style editor rather than WYSIWYG.

### Maturity

`yjs` 13.6.33 (2026-09-23) is the stable line. v14 is in beta (`14.0.0-16`) with API changes: snapshots are replaced, and packages move to `@y/*`. Yjs has 23k stars and lists users including JupyterLab, Nextcloud, Gitbook, AFFiNE and Proton Docs ([README](https://github.com/yjs/yjs)). Hocuspocus has 2.7k stars and is maintained by Tiptap. `y-codemirror.next` is small (213 stars) but maintained by the Yjs org.

Other CRDTs were noted but not evaluated in depth. Loro (`loro-crdt` 1.20.0) has explicit `fork`, `checkout` to a version, and `import` to merge forked documents ([Loro v1.0](https://loro.dev/blog/v1.0)), which maps well to copy-and-promote. It has no Hocuspocus-equivalent server and fewer editor bindings. Automerge 3.5.0 is the other mature option.

## Comparison

| | 1. Files + watcher | 2. Git per World | 3. Postgres rows | 4. Yjs per document |
|---|---|---|---|---|
| **GM writes while an Author types** | Last writer wins (whole file) | No live layer; conflicting commits | Version conflict; 3-way merge or a human | Character-level merge; GM must write as a diff (probe) |
| **History** | None | Full log, diffs, author per commit | Revisions table (custom) | gc:false snapshots (v13; changing in v14); readable history needs app-level revisions |
| **Undo / revert** | Editor-local only | Revert = commit old blobs (no `revert` cmd) | Write an old revision back | Per-user `UndoManager` by origin (probe); revert via revisions |
| **Copy a World into a Campaign** | `cp -r` | Branch, O(1) | `INSERT … SELECT` or copy-on-write | Apply World state to new doc (fork shares history) |
| **Promote to World** | Custom diff3 per file, needs base copy | Merge / cherry-pick, real conflicts and markers (probe) | Custom diff3 per doc, base = fork revision | `encodeStateAsUpdate(campaign, sv(world))`; all-or-nothing per doc, never conflicts, silently interleaves (probe) |
| **Transaction with game state** | No | No | Yes | Binary in Postgres yes; but the live doc is in memory, debounced store |
| **Fit with Bun + Hono + Postgres** | Bun `fs.watch` + WS; Lore outside Postgres | isomorphic-git runs on Bun (probe); second store on disk | Native (Drizzle, `pg`/Bun SQL, LISTEN/NOTIFY) | Hocuspocus 4 on Bun via crossws (probe); Hono wiring undocumented |
| **Library maturity** | Platform only | isomorphic-git mature, volunteer-run; nodegit dead | Mature; merge code custom | Yjs very mature (v14 transition pending); Hocuspocus active |
| **Custom code to write** | Most (locks/merge/history) | Live layer + git workflow | Merge + push + history | GM diff-apply, revisions, Promotion review |

The options also combine. The usual production shape is **4 + 3**: Yjs live, Postgres persistence and revisions. **4 + 2** (Yjs live, commit the markdown to git at Round boundaries for history and Promotion) also works, at the cost of a second store.

## Trade-offs that matter most

1. **Live co-editing of the same document by the GM and Authors, or turn-taking?** If an Author must be able to keep typing while the GM resolves a Round, a CRDT is needed, and Yjs + Hocuspocus is the mature fit. If "the GM holds the pen during resolution" is acceptable, Postgres rows with optimistic locking are much simpler.
2. **Promotion as a mechanical merge or a reviewed one.** Yjs promotes everything since the fork, never flags conflicts, and interleaves divergent edits. Git and diff3 surface conflicts. Either way, a review UI that diffs markdown text is needed. Only the CRDT path needs the fork to have been made from the World's Yjs state.
3. **Where history lives.** Yjs history (snapshots) is not a readable log, and its API is changing in v14. Readable, revertible GM edits per Round point to an app-level revisions table (Postgres) or git commits.
4. **Markdown as source vs rich text.** `Y.Text` + CodeMirror keeps markdown canonical for the GM, frontmatter and file conventions. Tiptap/BlockNote give WYSIWYG but make markdown a lossy serialization.
5. **One store or two.** Postgres-only keeps Lore and game state transactional with one backup. Git or disk add a volume and a second consistency domain.
6. **Yjs v13 vs v14 timing.** The stable bindings target v13, while v14 changes the history APIs. Pin v13 and plan a migration, or wait.

## Probes

All probes ran in the session scratchpad, outside the repo, on Bun 1.3.14 with `yjs@13.6.33`, `fast-diff@1.3.0`, `isomorphic-git@1.45.10` and `@hocuspocus/server@4.10.0`. The core of the Yjs one:

```ts
// fork + promote
const campaign = new Y.Doc();
Y.applyUpdate(campaign, Y.encodeStateAsUpdate(world));          // copy = fork
// … edit world and campaign independently …
Y.applyUpdate(world, Y.encodeStateAsUpdate(campaign, Y.encodeStateVector(world))); // promote

// GM write as a diff
gm.transact(() => {
  let pos = 0;
  for (const [op, s] of diff(t.toString(), next)) {
    if (op === 0) pos += s.length;
    else if (op === -1) t.delete(pos, s.length);
    else { t.insert(pos, s); pos += s.length; }
  }
}, "gm");
```

## Sources

- Yjs: [README](https://github.com/yjs/yjs), [INTERNALS.md](https://github.com/yjs/yjs/blob/main/INTERNALS.md), [document updates](https://docs.yjs.dev/api/document-updates), [Y.Doc](https://docs.yjs.dev/api/y.doc), [Y.Text](https://docs.yjs.dev/api/shared-types/y.text), [UndoManager](https://docs.yjs.dev/api/undo-manager), [editor bindings](https://docs.yjs.dev/ecosystem/editor-bindings), [y-codemirror.next](https://github.com/yjs/y-codemirror.next), [y-websocket-server](https://github.com/yjs/y-websocket-server)
- Hocuspocus: [v4 release notes](https://tiptap.dev/blog/release-notes/hocuspocus-4-stable-release), [examples](https://tiptap.dev/docs/hocuspocus/server/examples), [hooks](https://tiptap.dev/docs/hocuspocus/server/hooks), [Database extension](https://tiptap.dev/docs/hocuspocus/server/extensions/database), [Redis extension](https://tiptap.dev/docs/hocuspocus/server/extensions/redis), [repo](https://github.com/ueberdosis/hocuspocus), [crossws Bun adapter](https://crossws.h3.dev/adapters/bun)
- Editors: [Tiptap markdown](https://tiptap.dev/docs/editor/markdown), [Tiptap Collaboration](https://tiptap.dev/docs/editor/extensions/functionality/collaboration), [BlockNote markdown import](https://www.blocknotejs.org/docs/features/import/markdown), [CodeMirror lang-markdown](https://github.com/codemirror/lang-markdown)
- Git: [isomorphic-git README](https://github.com/isomorphic-git/isomorphic-git), [commands](https://isomorphic-git.org/docs/en/alphabetic), [merge](https://isomorphic-git.org/docs/en/merge), [mergeDriver](https://isomorphic-git.org/docs/en/mergeDriver), [fs](https://isomorphic-git.org/docs/en/fs), [nodegit](https://github.com/nodegit/nodegit), [simple-git](https://github.com/steveukx/git-js)
- Bun / Hono: [watch a directory](https://bun.sh/guides/read-file/watch), [Node.js compatibility](https://bun.sh/docs/runtime/nodejs-apis), [WebSockets](https://bun.sh/docs/api/websockets), [SQL](https://bun.sh/docs/api/sql), [Hono WebSocket helper](https://hono.dev/docs/helpers/websocket), [Node fs.watch](https://nodejs.org/api/fs.html#fswatchfilename-options-listener)
- Postgres: [NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html), [LISTEN](https://www.postgresql.org/docs/current/sql-listen.html), [node-postgres Client](https://node-postgres.com/apis/client), [Drizzle pg column types](https://orm.drizzle.team/docs/column-types/pg), [node-diff3](https://github.com/bhousel/node-diff3)
- Other CRDTs: [Loro v1.0](https://loro.dev/blog/v1.0)
- Versions and dates: npm registry (`registry.npmjs.org`), read 2026-12-13.
