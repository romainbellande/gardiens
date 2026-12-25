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
   ```

4. Create the tables, then the Player account:

   ```bash
   bun run db:migrate
   bun run db:seed
   ```

> **The migrations need an empty database.** A `gardiens` database left over from the earlier version of this project has tables with the same names, so `db:migrate` fails on it. Create a new database under another name, as above, and point `DATABASE_URL` at it. Do not drop the old database unless you are sure nobody needs its data: that cannot be undone.

### The Player account

Registration is closed: the server refuses sign-up requests, and `bun run db:seed` is the only way to create an account. It reads `PLAYER_EMAIL` and `PLAYER_PASSWORD`, which only this command needs, so the server starts without them.

The command is safe to repeat. If the account exists, nothing changes, its password included. To add another Player, run it again with another email.

Then, run the development server:

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser and sign in with the seeded account.
The API is running at [http://localhost:3000](http://localhost:3000).

## Tests

With Postgres running, one command runs every test:

```bash
bun run test
```

The tests call the tRPC router in-process against a real Postgres. They use their own database, `gardiens_test`, which they create and migrate themselves. They read neither `.env` files nor `DATABASE_URL`. To use another server, set `TEST_DATABASE_URL`; the database name must end in `_test`.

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
│       └── lores/   # The worlds of the game, one Markdown file each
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
- `bun run db:push`: Push the schema without a migration. For throwaway databases only: `db:migrate` fails afterwards
- `bun run db:studio`: Open database studio UI
- `bun run check`: Run Biome formatting and linting

## Better Auth Schema Generation

After changing auth plugins or schema options, run `bun run auth:generate` from the project root. The script runs the Better Auth CLI through `varlock run` from the owning app directory, loading the auth instance from `src/services.ts`. Review the schema changes, then use your ORM's migration workflow to apply them.
