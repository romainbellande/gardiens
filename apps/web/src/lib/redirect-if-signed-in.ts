import { redirect } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";

/** `beforeLoad` guard: signed-in visitors skip the title screen and login. */
export async function redirectIfSignedIn() {
	const session = await authClient.getSession();
	if (session.data) {
		throw redirect({ to: "/dashboard" });
	}
}
