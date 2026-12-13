/**
 * Seeds the local dev stack for browser checks: a test user plus one
 * ready-made Character. Needs the server (:3000) running and the schema
 * pushed (`bun run db:push`). Safe to rerun: reuses the user, adds a Character.
 *
 *   bun run dev:seed   # prints the sheet URL
 */
const SERVER = process.env.SERVER_URL ?? "http://localhost:3000";
const WEB = process.env.WEB_URL ?? "http://localhost:3001";
const EMAIL = "qa@example.com";
const PASSWORD = "Passw0rd-qa-12345";

const headers = { "content-type": "application/json", origin: WEB };

async function authenticate(): Promise<string> {
	for (const path of ["sign-up/email", "sign-in/email"]) {
		const res = await fetch(`${SERVER}/api/auth/${path}`, {
			method: "POST",
			headers,
			body: JSON.stringify({
				name: "QA Tester",
				email: EMAIL,
				password: PASSWORD,
			}),
		});
		if (res.ok) {
			const cookie = res.headers
				.getSetCookie()
				.map((c) => c.split(";")[0])
				.join("; ");
			if (cookie) return cookie;
		}
	}
	throw new Error(`Could not sign up or sign in as ${EMAIL} on ${SERVER}`);
}

const cookie = await authenticate();
const res = await fetch(`${SERVER}/trpc/character.adoptReadyMade`, {
	method: "POST",
	headers: { ...headers, cookie },
	body: JSON.stringify({
		campaignId: "dev-campaign",
		readyMadeId: "ready-fighter",
		name: "Brann",
	}),
});
const json = (await res.json()) as {
	result?: { data: { id: string } };
	error?: { message: string };
};
if (!json.result) {
	throw new Error(
		`adoptReadyMade failed: ${json.error?.message ?? res.status} (is the schema pushed? run \`bun run db:push\`)`,
	);
}
console.log(`login:  ${EMAIL} / ${PASSWORD}`);
console.log(`sheet:  ${WEB}/characters/${json.result.data.id}`);
