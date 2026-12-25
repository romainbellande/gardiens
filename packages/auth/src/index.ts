import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@gardiens/db";
import * as schema from "@gardiens/db/schema/auth";
import { betterAuth } from "better-auth";

export type AuthConfig = {
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
	CORS_ORIGIN: string;
};

export function createAuth(
	env: AuthConfig,
	database: Database,
	desktopOrigins: readonly string[] = [],
) {
	return betterAuth({
		database: drizzleAdapter(database, {
			provider: "pg",
			schema,
		}),
		trustedOrigins: [env.CORS_ORIGIN, ...desktopOrigins],
		// Accounts are created by the seed command only, see ensurePlayer.
		emailAndPassword: { enabled: true, disableSignUp: true },
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		advanced: {
			defaultCookieAttributes: {
				sameSite: "none",
				secure: true,
				httpOnly: true,
			},
		},
		plugins: [],
	});
}

export type Auth = ReturnType<typeof createAuth>;

export type Session = Auth["$Infer"]["Session"];

/**
 * Makes sure a Player with this email can sign in, creating what is missing.
 *
 * Safe to repeat: an existing Player keeps their current password.
 */
export async function ensurePlayer(
	auth: Auth,
	player: { email: string; password: string; name: string },
): Promise<"created" | "unchanged"> {
	const { internalAdapter, password } = await auth.$context;
	const existing = await internalAdapter.findUserByEmail(player.email, {
		includeAccounts: true,
	});
	if (existing?.accounts.some(({ providerId }) => providerId === "credential"))
		return "unchanged";

	const hash = await password.hash(player.password);
	const user =
		existing?.user ??
		(await internalAdapter.createUser(
			{ name: player.name, email: player.email, emailVerified: true },
			{ method: "email-password" },
		));
	await internalAdapter.linkAccount({
		userId: user.id,
		accountId: user.id,
		providerId: "credential",
		password: hash,
	});
	return "created";
}
