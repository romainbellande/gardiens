import { expect, test } from "bun:test";

import { setupApi } from "./setup";

const api = await setupApi();

test("a caller without a session is refused", async () => {
	await expect(api.visitor.player.me()).rejects.toMatchObject({
		code: "UNAUTHORIZED",
	});
});

test("a signed-in Player gets their own account", async () => {
	const alice = await (await api.signIn()).player.me();
	const bob = await (await api.signIn()).player.me();

	expect(alice.email).toEndWith("@example.com");
	expect(alice.id).not.toBe(bob.id);
});
