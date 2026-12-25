import { appRouter } from "@gardiens/api/routers/index";
import { trpcServer } from "@hono/trpc-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { createContext } from "./context";
import { ENV } from "./env.server";
import { auth } from "./services";

const app = new Hono();

app.use(logger());
app.use(
	"/*",
	cors({
		origin: ENV.CORS_ORIGIN,
		allowMethods: ["GET", "POST", "OPTIONS"],
		allowHeaders: ["Content-Type", "Authorization"],
		credentials: true,
	}),
);

// Far more than the longest backstory. Bun alone accepts 128 MB, or any size in
// chunks, even from someone without a session.
app.use(bodyLimit({ maxSize: 256 * 1024 }));

app.on(["POST", "GET"], "/api/auth/*", async (c) => auth.handler(c.req.raw));

app.use(
	"/trpc/*",
	trpcServer({
		endpoint: "/trpc",
		router: appRouter,
		createContext: (_opts, context) => {
			return createContext({ context });
		},
		// Players only learn that something failed: say why here.
		onError: ({ error, path }) => {
			if (
				error.code === "SERVICE_UNAVAILABLE" ||
				error.code === "INTERNAL_SERVER_ERROR"
			) {
				console.error(`${path}: ${error.message}.`, error.cause);
			}
		},
	}),
);

app.get("/", (c) => {
	return c.text("OK");
});

export default {
	port: ENV.PORT,
	fetch: app.fetch,
	// Bun drops a connection that stays silent for 10 seconds, but the rules
	// service may take longer, starting it included.
	idleTimeout: 60,
};
