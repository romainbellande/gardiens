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

type Envelope<T> = { result?: { data: T }; error?: { message: string } };

async function call<T>(procedure: string, input: unknown): Promise<T> {
	const res = await fetch(`${SERVER}/trpc/${procedure}`, {
		method: "POST",
		headers: { ...headers, cookie },
		body: JSON.stringify(input),
	});
	const json = (await res.json()) as Envelope<T>;
	if (!json.result) {
		throw new Error(
			`${procedure} failed: ${json.error?.message ?? res.status} (is the schema pushed? run \`bun run db:push\`)`,
		);
	}
	return json.result.data;
}

// A Campaign needs a World and a Host: the seeded user is both.
const world = await call<{ id: string }>("world.create", { name: "Monde QA" });
const campaign = await call<{ id: string }>("campaign.create", {
	worldId: world.id,
	name: "Campagne QA",
});
const character = await call<{ id: string }>("character.adoptReadyMade", {
	campaignId: campaign.id,
	readyMadeId: "ready-fighter",
	name: "Brann",
});
console.log(`login:  ${EMAIL} / ${PASSWORD}`);
console.log(`sheet:  ${WEB}/characters/${character.id}`);
