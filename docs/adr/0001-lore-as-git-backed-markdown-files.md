# Lore is git-backed markdown files on disk, edited one writer at a time

Lore's source of truth is markdown files on the server's disk: one git repository per World, one clone per Campaign. It is never stored in Postgres, even though Postgres holds all game state. Campaigns can run for years while their Lore keeps changing, and plain files plus git give a durable, readable, revertible history (one commit per Round for the Game Master) and real conflict detection for Promotion and Inheritance. We also chose not to put a CRDT live-editing layer (Yjs/Hocuspocus) in front of the files, although the storage research leaned towards one. Play is turn-based, so writes never need to happen at the same time: an edit lock per Lore Entry, taken by the Game Master, the Scribe and Authors alike, is enough. "Real time" means viewers see a saved change without reloading.

## Considered Options

- **Lore in Postgres (Yjs binary + markdown column + revisions table)**: rejected. It is the research's lean and would share transactions with game state, but it puts long-lived narrative into the database and its CRDT data only ever grows.
- **Yjs/Hocuspocus layer over the files**: rejected. Simultaneous editing isn't needed in a turn-based game, and it would add a sync server and the diff-only write rule for the GM.

## Consequences

- Lore and game state cannot share a transaction. A Round record stores the Lore commit it produced, and a failed resolution resets the Campaign's Lore to the commit it had at the start of the Round.
- The server is the only writer. Editing the files outside it while it runs is unsupported, so no file watcher is needed.
