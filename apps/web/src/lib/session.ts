import { TRPCClientError } from "@trpc/client";

import { trpcClient } from "@/utils/trpc";

// The session cookie is out of reach of scripts, so this flag is the only way to
// tell a Player whose session ended from someone who never signed in.
const SIGNED_IN_KEY = "gardiens-signed-in";

export function isUnauthorized(error: unknown) {
	return (
		error instanceof TRPCClientError && error.data?.code === "UNAUTHORIZED"
	);
}

/** The signed-in Player, or null without a valid session. Throws if the server is down. */
export async function fetchPlayer() {
	try {
		return await trpcClient.player.me.query();
	} catch (error) {
		if (isUnauthorized(error)) return null;
		throw error;
	}
}

export function markSignedIn() {
	localStorage.setItem(SIGNED_IN_KEY, "1");
}

export function markSignedOut() {
	localStorage.removeItem(SIGNED_IN_KEY);
}

/** Only meaningful once the server has said there is no session. */
export function hasSessionExpired() {
	return localStorage.getItem(SIGNED_IN_KEY) !== null;
}
