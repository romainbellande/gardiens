# Run the web app

Read this before checking anything in a browser: responsive widths, tooltips, focus, visual acceptance criteria. Tests do not cover those.

1. Postgres: `bun run db:start`, then `bun run db:push` (a fresh volume has no tables, so queries fail with "Failed query").
2. Server (`:3000`) and web (`:3001`), each in the background: `bun run dev:server`, `bun run dev:web`. Both read `apps/*/.env`.
3. Seed: `bun run dev:seed` first RESETS the local data (truncates every table, deletes the Lore repositories; local database only; `--keep` skips the reset), then prints a login and the URL of a draft ready-made Character sheet.
4. Drive the page with the `agent-browser` skill, signed in as the seeded user. Check 360 px and desktop widths.
5. Stop the servers when done.

Gotchas:
- Characters need a real Campaign the user plays in; the seed creates a World and a Campaign for them. After schema changes, run `bun run db:push` again.
- A `sonner` toast sits over the bottom-right buttons after a save; wait for it or trigger the button with `eval`.
