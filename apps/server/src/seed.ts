import { ensurePlayer } from "@gardiens/auth";
import { z } from "zod";

import { ENV } from "./env.server";
import { auth, db } from "./services";

const playerSchema = z.object({
	PLAYER_EMAIL: z.string("is missing").pipe(z.email("is not an email address")),
	PLAYER_PASSWORD: z
		.string("is missing")
		// Better Auth's own limits, which it only checks on sign-up.
		.min(8, "must have at least 8 characters")
		.max(128, "must have at most 128 characters"),
});

const player = playerSchema.safeParse({
	PLAYER_EMAIL: ENV.PLAYER_EMAIL,
	PLAYER_PASSWORD: ENV.PLAYER_PASSWORD,
});

if (player.success) {
	const outcome = await ensurePlayer(auth, {
		email: player.data.PLAYER_EMAIL,
		password: player.data.PLAYER_PASSWORD,
		name: "Joueur",
	});
	console.log(
		outcome === "created"
			? "Player account created."
			: "This Player account already exists. Nothing changed, password included.",
	);
} else {
	console.error("Cannot create the Player account:");
	for (const { path, message } of player.error.issues) {
		console.error(`- ${path.join(".")} ${message}`);
	}
	console.error("Set these variables in apps/server/.env, then try again.");
	process.exitCode = 1;
}

await db.$client.end();
