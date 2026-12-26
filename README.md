# gardiens

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines React, TanStack Router, Hono, TRPC, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **TanStack Router** - File-based routing with full type safety
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **Shared UI package** - shadcn/ui primitives live in `packages/ui`
- **Hono** - Lightweight, performant server framework
- **tRPC** - End-to-end type-safe APIs
- **Bun** - Runtime environment
- **Drizzle** - TypeScript-first ORM
- **PostgreSQL** - Database engine
- **Authentication** - Better-Auth
- **Turborepo** - Optimized monorepo build system
- **Biome** - Linting and formatting

## Getting Started

You need:

- [Bun](https://bun.sh) 1.3.14, the version named in `package.json`
- [Docker](https://docs.docker.com/get-docker/) with Compose, for the bundled Postgres. Not needed if you use your own
- Git, Node.js (tried with version 24) and npm, for the [rules service](#rules)
- a key for the [story model](#story-model)

First, install the dependencies:

```bash
bun install
```

## Database Setup

This project uses PostgreSQL with Drizzle ORM. Tables are created by the migrations in `packages/db/src/migrations`.

1. Start the bundled Postgres with `bun run db:start`, or use your own.
2. Create an empty database for the game:

   ```bash
   docker exec gardiens-postgres createdb -U postgres gardiens_mvp
   ```

3. Fill in `apps/server/.env`. The variables are described in `apps/server/.env.schema`:

   ```bash
   DATABASE_URL=postgresql://postgres:password@localhost:5432/gardiens_mvp
   BETTER_AUTH_SECRET=   # at least 32 characters, for example from: openssl rand -base64 32
   BETTER_AUTH_URL=http://localhost:3000
   CORS_ORIGIN=http://localhost:3001
   PLAYER_EMAIL=joueur@example.com
   PLAYER_PASSWORD=      # 8 to 128 characters
   MODEL_API_KEY=        # key of the story model, see "Story model"
   ```

   To use other ports, see [Ports](#ports).

4. Create the tables, then the Player account:

   ```bash
   bun run db:migrate
   bun run db:seed
   ```

> **The migrations need an empty database.** A `gardiens` database left over from the earlier version of this project has tables with the same names, so `db:migrate` fails on it. Create a new database under another name, as above, and point `DATABASE_URL` at it. Do not drop the old database unless you are sure nobody needs its data: that cannot be undone.

5. Set up the rules service, see [Rules](#rules):

   ```bash
   bun run dnd-mcp:setup
   ```

### The Player account

Registration is closed: the server refuses sign-up requests, and `bun run db:seed` is the only way to create an account. It reads `PLAYER_EMAIL` and `PLAYER_PASSWORD`, which only this command needs.

The `dev` and `start` scripts of the server leave both variables out, with `_VARLOCK_FILTER`. Keep that filter if you start the server in another way: Varlock blocks any answer that contains a sensitive value, so with these variables loaded nobody can sign in.

The command is safe to repeat. If the account exists, nothing changes, its password included. To add another Player, run it again with another email.

## Start the game

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser and sign in with the seeded account.
The API is running at [http://localhost:3000](http://localhost:3000).

### Ports

The server listens on `PORT`, 3000 by default, and the development server of the web app on `WEB_PORT`, 3001 by default. Set them in `apps/server/.env` and `apps/web/.env`, or in front of `bun run dev`, `bun run dev:server` or `bun run dev:web`.

The two apps also need each other's address, so change these with the ports:

| For another | also set |
| --- | --- |
| `PORT` | `BETTER_AUTH_URL` for the server, `VITE_SERVER_URL` for the web app |
| `WEB_PORT` | `CORS_ORIGIN` for the server |

For example, all at once:

```bash
PORT=4100 BETTER_AUTH_URL=http://localhost:4100 VITE_SERVER_URL=http://localhost:4100 \
WEB_PORT=4101 CORS_ORIGIN=http://localhost:4101 bun run dev
```

### Production build

`bun run build`, then `bun run start` in `apps/server`, which sets `NODE_ENV=production` and listens on `PORT` too. The web app is the static files of `apps/web/dist`. The address of the server is written into them, so set `VITE_SERVER_URL` before the build.

Only a production server limits sign-in attempts, to 3 in 10 seconds for one address. That address comes from the `X-Forwarded-For` header, and all visitors share one count without it. Before you open the server to the internet, put it behind a proxy that sets this header itself, or a stranger can get around the limit or lock the Player out. See Better Auth's `advanced.ipAddress` options.

## Tests

With Postgres running, one command runs every test:

```bash
bun run test
```

The tests call the tRPC router in-process against a real Postgres, without network access: they replay recorded answers of the rules service, use a fake story model and choose what the dice show, so they need no model key. They use their own database, `gardiens_test`, which they create and migrate themselves. They read neither `.env` files nor `DATABASE_URL`. To use another server, set `TEST_DATABASE_URL`; the database name must end in `_test`.

A test file starts with `setupApi()` from `packages/api/test/setup.ts`:

```ts
const api = await setupApi();

test("...", async () => {
	const player = await api.signIn(); // a new Player on each call
	await player.player.me();
	await api.visitor.player.me(); // no session: refused
});
```

Each file gets its own empty set of tables, deleted at the end, so files can run in parallel. An interrupted run can leave a `test_...` schema behind in the test database, which is harmless.

## Lores

The worlds of the game are Markdown files in `apps/server/lores`. To add one, add a file and restart the server, which refuses to start on an invalid Lore and says what is wrong. The format is described in [docs/lores.md](docs/lores.md).

A production build reads the same folder: deploy `apps/server/lores` next to `apps/server/dist`.

## Rules

Character sheets are computed by [dnd-mcp](https://github.com/heffrey78/dnd-mcp), a program that reads the rules from the public [Open5e](https://open5e.com) API. The server starts it as a child process when a Player first needs a sheet, starts it again if it dies, and never passes it the server's own environment variables. Creating a Character therefore needs network access.

`bun run dnd-mcp:setup` puts it in `apps/server/.dnd-mcp`, which Git ignores. The command needs Git, Node.js and npm. It checks out commit `3a82eccaaa79ede41906104ccb85141a94568af6`, installs the exact versions of its lockfile without running any package script, and builds it. Running it again does nothing, unless the pinned commit in `apps/server/src/setup-dnd-mcp.ts` has changed. Without it, the server starts but cannot compute a sheet.

A production build looks for the same folder: deploy `apps/server/.dnd-mcp` next to `apps/server/dist`, on a machine that has Node.js.

dnd-mcp declares the MIT licence in its `package.json`, but its repository has no licence file. Confirm this with its author before distributing the game together with it.

Only `packages/api/src/rules.ts` reads its answers. The numbers of weapons, armour, enemies and spells do not come from it: they are in static tables, `packages/api/src/srd-gear.ts` and `srd-spells.ts`, which tests compare with what dnd-mcp says. Never remove an entry from these tables, because stored Adventures refer to it.

In an Adventure, the Character becomes a hero with hit points, equipment and an inventory of 20 Items, or of 30 or 40 with a bag. A bag takes no place itself, and replaces the one before it. The Character itself never changes, so each Adventure stores its own hero with its first Chapter. Where none is stored, as in an Adventure older than heroes, the class gives the starting state: `CLASS_GEAR` in `srd-gear.ts`. The rules of the hero are in `packages/api/src/hero.ts`.

Some Events are fights against one enemy, Round after Round. A Round is a Turn, stored with every die. `packages/api/src/combat.ts` plays it from the hero, the enemy and the last Round. Enemies have the numbers of a creature of the same table, and one attack without special effects.

Eight classes cast spells, always the same ones for a class: `CLASS_MAGIC` in `srd-spells.ts`. In a Round, a spell takes the place of the attack, or comes with it. Outside a fight, `adventure.castSpell` casts one that heals. Every spell uses up one of the hero's slots, which come back with the next Chapter, and for a Warlock after each fight too. The rules are in `packages/api/src/magic.ts`. They leave out some of the SRD:

- There are no cantrips in the list. The plain attack of a spellcaster already uses the ability they cast with, without limit, and stands for them.
- A spell does one thing: Guiding Bolt gives no advantage afterwards, and Thunderwave pushes nobody away.
- A spell that the hero had no time to cast, a heal that a potion made useless and a Divine Smite that missed use nothing up. A mark cannot be cast twice in a fight.

The tests replay answers recorded from the real program. To record them again, run this command, then look at `git diff` to see what changed:

```bash
bun run --filter @gardiens/api dnd-mcp:record
```

The French names of abilities, skills, classes and backgrounds are in `packages/api/src/srd.ts`, by SRD key. They are those of the [official French SRD 5.2.1](https://media.dndbeyond.com/compendium-images/srd/5.2/FR_SRD_CC_v5.2.1.pdf).

A Player never assigns ability scores. They answer the scenes of `packages/api/src/story-questions.ts`, whose answers each favour two abilities, and the server ranks the abilities from that. When you change a scene, keep each ability first in as many answers as the others: a test plays every combination and fails when one ability wins too often or too rarely.

## Story model

Starting an Adventure has its first Chapter written by a language model, in the background, in a little over a minute. The next ones are written the same way, each when the Player asks for it at an Ending that their hero survived. Before that, the model sums up the Chapter that ended. The server needs `MODEL_API_KEY` to start. Two more variables have defaults:

- `MODEL_BASE_URL` (`https://api.neuralwatt.com/v1`): any API that follows OpenAI's chat completions, with streaming. The requests also carry `thinking_token_budget`, which vLLM and Neuralwatt know. Another provider may refuse it.
- `MODEL_NAME` (`deepseek-v4.1-flash`)

The full Lore, the Character's sheet, name and backstory are sent to that provider. For a next Chapter, so are the Summaries of the earlier ones, the last Ending and the Items the hero carries. For a Summary, only what the Player read and did in that Chapter is. The Player's account is never sent.

- `packages/api/src/story-model.ts` sends the request. The server logs the tokens and seconds of each reply, and whether it was a `summary` or a `chapter`. The limits of tokens for each are there too.
- `packages/api/src/chapter-prompt.ts` is the prompt of a Chapter. It gives the model a frame to fill in, which keeps every rule.
- `packages/api/src/chapter-frames.ts` holds the frames: the kind of every Item, every Event with its purpose and its links, which Events are fights, where the Items are found, and which Choices need one. Their shapes differ (18 to 20 Events, two of them fights, 4 to 8 on a path, 7 to 10 Endings), and one of them has a bag to find. Each Adventure of a Player takes the next frame in the list, and so does each retry. The repairs of a Chapter keep its frame. `frame.ts` says what to keep in every frame, and shows a frame to the model.
- `packages/api/src/next-chapter-frames.ts` holds those of the next Chapters, which start from the last Ending and not from an arrival. Some of their purposes have two wordings, one for a conflict that is still open and one for after a victory. An Adventure goes through this list by itself, without changing which frame a first Chapter takes. It skips the frame of the Chapter that has just ended, so two in a row never have the same shape, even after failures. Each has a bag, and a Choice for a story Item of an earlier Chapter: the frame lists the ids of those that the hero carries, and the model picks one.
- `packages/api/src/summary.ts` is the prompt of a Summary, and refuses one that is empty, cut off or over 2,000 characters. `story-so-far.ts` gathers what a next Chapter follows from.
- `packages/api/src/chapter-rules.ts` refuses a Chapter that breaks a rule, with the list of every problem. `chapter-item-rules.ts` does so for the Items, and the size limits are in `chapter-limits.ts`.

Several Choices can lead to the same Event, so its text only says what is true for every Player who reaches it. What a Choice did is told by its consequence, a short text shown before the next Event. A Skill Test has two, one for a success and one for a failure. In a frame, a success leads where no plain Choice of the same Event does. The consequence of a Choice that was not taken, or of the other result, never leaves the server.

A fight has three: victory, defeat and flight. The model picks its enemy by name from those of the Lore, and tells what comes before and after, never how the fight went. The server copies the enemy into the Chapter, so an Adventure goes on even if its Lore changes or disappears. A defeat that leads to an Ending with the outcome `death` kills the hero. After any other, the hero goes on with 1 hit point, and in the frames no path then meets another fight. A Chapter has at least one fight, and at most two on a path.

The model names and describes the Items of a Chapter, and chooses a weapon or an armour by its SRD key among those that the hero's class is trained to use. Its numbers come from `packages/api/src/srd-gear.ts`, and never from the model. A class that wears no armour gets a potion instead, and so does a hero whose bag is as large as the one of the frame. An Item shows in a consequence, which never says that the hero takes it: what does not fit in the inventory stays nearby. No other text may give the hero an object, or take one away.

Some Choices need a story Item. The server sends them only while the hero carries it, and refuses them otherwise as it refuses a Choice that does not exist. The Item comes from the same Chapter, or from an earlier one if the hero still carried it when the Chapter was written. A hero without any story Item then gets a frame without the Choice that needs an old one. These Choices come on top of three others, so nobody is stuck without the Item.

A test fills in every frame for every class, with and without a bag and old Items, and fails when one no longer respects the limits. Tune both together. A new frame only has to join its list.

A next Chapter is saved together with its hero: back at full hit points, without the Items left nearby, and with two potions again if there is room. Until then nothing of the Adventure changes, so a failed generation costs nothing. No Chapter follows a death.

The model knows the earlier Chapters by their Summaries alone, in order, and the last Ending in full. A Summary is written from the Events read, the Choices made, their results and the Ending. The Lore and the ways not taken stay out of it, so it cannot give a secret away. It is saved with its Chapter as soon as it is written, and a retry does not ask for it again. A Chapter that was continued without one stays without one.

The Player gets the Summaries too, as a reminder: `adventure.get` lists the earlier Chapters with their number, title, outcome and Summary. `adventure.rereadChapter` gives one of them in full, with only what the Player read, did, rolled and found. Both read what is stored, so they work without the Lore.

As long as no Chapter of the Adventure ended in `victory`, the main conflict of the Lore goes on, and its mystery is kept for the `victory` Endings. Once one did, however long ago, the prompt says that the conflict is settled: the next Chapters tell what the victory cost or left open, and their own `victory` settles that.

When a Chapter is refused, the server logs the problems and sends them back to the model with the Chapter, to correct it. A generation makes up to three attempts. A Summary has two, of 40 seconds each, and the same is asked again: if both fail, so does the generation. The logs say which of the two requests failed and why, without the text of the story. A reply that never comes is a failed attempt too: the server waits before the next one, for as long as the provider's `Retry-After` header says or 15 seconds. It does not repeat a request that the provider will always refuse, for example with a wrong key.

A generation has 5 minutes, the Summary and all attempts and waits included. After a slow Summary, only two attempts may be left for the Chapter. After that it counts as failed, even if the server stopped in the middle, and what it still brings is dropped. The Player then finds a button to start a new one. The rules are in `packages/api/src/generation.ts`, and the time for one reply is in `apps/server/src/story-model.ts`.

A Player can have three Chapters written at the same time, `MAX_RUNNING` in the same file. The server refuses more until one ends. Nothing limits how many a Player starts in a day, so set a spending limit with the provider if that matters.

## UI Customization

React web apps in this stack share shadcn/ui primitives through `packages/ui`.

- Change design tokens and global styles in `packages/ui/src/styles/globals.css`. Fonts are bundled from npm packages, nothing is loaded from a third party
- Titles use `font-heading`, story text uses `font-serif text-story max-w-measure`, and everything else keeps the default sans
- Update shared primitives in `packages/ui/src/components/*`
- Adjust shadcn aliases or style config in `packages/ui/components.json` and `apps/web/components.json`

### Add more shared components

Run this from the project root to add more primitives to the shared UI package:

```bash
npx shadcn@latest add accordion dialog popover sheet table -c packages/ui
```

Import shared components like this:

```tsx
import { Button } from "@gardiens/ui/components/button";
```

### Add app-specific blocks

If you want to add app-specific blocks instead of shared primitives, run the shadcn CLI from `apps/web`.

## Environment Configuration

Each app owns its environment schema in `.env.schema`. Varlock generates `src/env.ts` during installation. Run `bun run env:generate` after changing a schema. Commit schemas, and keep secrets in ignored env files or your deployment platform.

Import the generated `ENV` accessor in application code. Shared database and auth packages receive configuration or initialized clients from the application. See [Varlock's monorepo guide](https://varlock.dev/guides/monorepos/).

Bun's automatic env loading is disabled in `bunfig.toml`. The framework integration or server bootstrap loads Varlock. Node deployments must include Varlock and its dependencies alongside the app schema.

Run standalone Node/Bun tools that use Varlock from the owning app directory so they load that app's schema and env files. `env:generate` only generates TypeScript files; it does not initialize environment values in a subsequent command.

## Git Hooks and Formatting

- Run checks: `bun run check`

## Project Structure

```
gardiens/
├── apps/
│   ├── web/         # Frontend application (React + TanStack Router)
│   └── server/      # Backend API (Hono, TRPC)
│       ├── lores/     # The worlds of the game, one Markdown file each
│       └── .dnd-mcp/  # The rules service, fetched by `bun run dnd-mcp:setup`
├── packages/
│   ├── ui/          # Shared shadcn/ui components and styles
│   ├── api/         # API layer / business logic
│   ├── auth/        # Authentication configuration & logic
│   └── db/          # Database schema & queries
```

## Available Scripts

- `bun run dev`: Start all applications in development mode
- `bun run build`: Build all applications
- `bun run dev:web`: Start only the web application
- `bun run dev:server`: Start only the server
- `bun run check-types`: Check TypeScript types across all apps
- `bun run test`: Run all tests, see [Tests](#tests)
- `bun run db:generate`: Generate a migration after a schema change
- `bun run db:migrate`: Apply the migrations
- `bun run db:seed`: Create the Player account
- `bun run dnd-mcp:setup`: Fetch and build the rules service, see [Rules](#rules)
- `bun run db:push`: Push the schema without a migration. For throwaway databases only: `db:migrate` fails afterwards
- `bun run db:studio`: Open database studio UI
- `bun run check`: Run Biome formatting and linting

## Better Auth Schema Generation

After changing auth plugins or schema options, run `bun run auth:generate` from the project root. The script runs the Better Auth CLI through `varlock run` from the owning app directory, loading the auth instance from `src/services.ts`. Review the schema changes, then use your ORM's migration workflow to apply them.
