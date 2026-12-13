/**
 * PROTOTYPE, throwaway. Measures what the Round loop prototype stubs: how long the
 * table waits between "Round closes" and "first word of the Narration" on the real GM
 * model, and how fast the Narration then streams.
 *
 * One Round = two calls, like the Resolve → Narrate split in "Game Master tools and guardrails":
 *   1. Resolve: the GM sees the Actions and must request checks via a tool (streamed).
 *   2. Narrate: the server answers with rolled results; the GM streams the French Narration.
 *
 * Run:  NEURALWATT_API_KEY=... bun packages/api/src/round/measure-gm-latency.prototype.ts [runs=3]
 * Env:  GM_BASE_URL (default https://api.neuralwatt.com/v1), GM_MODEL (default deepseek-v4.1-flash),
 *       GM_REASONING (default low; "none" to compare)
 */

const BASE = process.env.GM_BASE_URL ?? "https://api.neuralwatt.com/v1";
const MODEL = process.env.GM_MODEL ?? "deepseek-v4.1-flash";
const REASONING = process.env.GM_REASONING ?? "low";
const KEY = process.env.NEURALWATT_API_KEY;
const RUNS = Number(process.argv[2] ?? 3);
if (!KEY) {
	console.error("Set NEURALWATT_API_KEY");
	process.exit(1);
}

// ~4k tokens of Lore index, the size the GM sees every Round (frontmatter summaries).
const LORE_INDEX = Array.from({ length: 120 }, (_, i) => {
	const kinds = ["lieu", "pnj", "faction", "objet", "intrigue"];
	return `- lore/${kinds[i % 5]}/entree-${i}.md — ${kinds[i % 5]} n°${i} : résumé court de deux lignes décrivant son rôle dans la campagne, ses liens et ce que le groupe en sait.`;
}).join("\n");

const SYSTEM = `Tu es le Maître du jeu de Gardiens, un livre dont vous êtes le héros joué à plusieurs, sous les règles du SRD 5.2.1.
Tu écris en français. Tu ne lances jamais de dés : pour toute action risquée, appelle l'outil request_check, le serveur lance les dés.
Phase Resolve : décide quelles Actions demandent un test et appelle request_check pour chacune, en un seul tour. N'écris pas encore la Narration.
Phase Narrate : quand tu reçois les résultats, écris une seule Narration de 150 à 250 mots qui résout toutes les Actions, puis propose 2 à 4 Choix par Personnage.

Index du Lore de la campagne :
${LORE_INDEX}

La campagne jusqu'ici : le groupe a quitté le village de Brocéliande-sur-Loir pour enquêter sur les disparitions près de la crypte d'Orvault. Ils ont rencontré le prieur, qui leur a confié une clé brisée.`;

const TOOLS = [
	{
		type: "function",
		function: {
			name: "request_check",
			description: "Ask the server to roll an SRD 5.2.1 ability check for one Character.",
			parameters: {
				type: "object",
				properties: {
					character: { type: "string" },
					skill: { type: "string", description: "SRD skill name in French, e.g. Athlétisme" },
					dc: { type: "integer", minimum: 5, maximum: 30 },
					reason: { type: "string" },
				},
				required: ["character", "skill", "dc"],
			},
		},
	},
];

const CAST = [
	["Aelis", "J'escalade la façade pour atteindre la lucarne."],
	["Brannoc", "Forcer la porte à l'épaule."],
	["Sœur Ilse", "Écouter derrière la pierre."],
	["Pip", "Je crochète la serrure de la grille latérale pendant que les autres font diversion."],
	["Kaelen", "Monter la garde sur le sentier."],
];

type Timing = { firstByte: number; firstReasoning?: number; firstContent?: number; firstTool?: number; end: number; outTokens?: number; reasoningTokens?: number; toolCalls: { id: string; name: string; args: string }[]; content: string };

async function streamCall(messages: unknown[], withTools: boolean): Promise<Timing> {
	const t0 = performance.now();
	const res = await fetch(`${BASE}/chat/completions`, {
		method: "POST",
		headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
		body: JSON.stringify({
			model: MODEL,
			messages,
			stream: true,
			stream_options: { include_usage: true },
			store: false,
			...(REASONING === "none" ? {} : { reasoning_effort: REASONING }),
			...(withTools ? { tools: TOOLS, tool_choice: "required" } : {}),
			max_tokens: 1200,
		}),
	});
	if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
	const t: Timing = { firstByte: 0, end: 0, toolCalls: [], content: "" };
	const ms = () => performance.now() - t0;
	const dec = new TextDecoder();
	let buf = "";
	for await (const chunk of res.body) {
		if (!t.firstByte) t.firstByte = ms();
		buf += dec.decode(chunk, { stream: true });
		const lines = buf.split("\n");
		buf = lines.pop() ?? "";
		for (const line of lines) {
			if (!line.startsWith("data:")) continue;
			const data = line.slice(5).trim();
			if (data === "[DONE]") continue;
			const ev = JSON.parse(data);
			if (ev.usage) {
				t.outTokens = ev.usage.completion_tokens;
				t.reasoningTokens = ev.usage.completion_tokens_details?.reasoning_tokens;
			}
			const delta = ev.choices?.[0]?.delta;
			if (!delta) continue;
			if ((delta.reasoning || delta.reasoning_content) && t.firstReasoning === undefined) t.firstReasoning = ms();
			if (delta.content) {
				if (t.firstContent === undefined) t.firstContent = ms();
				t.content += delta.content;
			}
			for (const tc of delta.tool_calls ?? []) {
				if (t.firstTool === undefined) t.firstTool = ms();
				const slot = (t.toolCalls[tc.index] ??= { id: "", name: "", args: "" });
				if (tc.id) slot.id = tc.id;
				if (tc.function?.name) slot.name += tc.function.name;
				if (tc.function?.arguments) slot.args += tc.function.arguments;
			}
		}
	}
	t.end = ms();
	return t;
}

async function round(players: number) {
	const actions = CAST.slice(0, players).map(([who, what]) => `- ${who} : ${what}`).join("\n");
	const messages: unknown[] = [
		{ role: "system", content: SYSTEM },
		{ role: "user", content: `Phase Resolve. Scène : la porte de la crypte d'Orvault, sous la pluie. Actions du Round :\n${actions}` },
	];
	const resolve = await streamCall(messages, true);
	messages.push({ role: "assistant", content: resolve.content || null, tool_calls: resolve.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args } })) });
	for (const c of resolve.toolCalls) {
		const d20 = 1 + Math.floor(Math.random() * 20);
		messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ d20, modifier: 3, total: d20 + 3 }) });
	}
	messages.push({ role: "user", content: "Phase Narrate. Écris la Narration maintenant." });
	const narrate = await streamCall(messages, false);
	const firstWord = resolve.end + (narrate.firstContent ?? narrate.end);
	const streamSec = (narrate.end - (narrate.firstContent ?? narrate.end)) / 1000;
	return {
		players,
		resolveFirstByte: resolve.firstByte,
		resolveFirstTool: resolve.firstTool,
		resolveEnd: resolve.end,
		checks: resolve.toolCalls.length,
		resolveReasoningTokens: resolve.reasoningTokens,
		narrateFirstContent: narrate.firstContent,
		closeToFirstWord: firstWord,
		narrationSec: streamSec,
		narrationTokPerSec: narrate.outTokens && streamSec > 0 ? (narrate.outTokens - (narrate.reasoningTokens ?? 0)) / streamSec : undefined,
		words: narrate.content.split(/\s+/).filter(Boolean).length,
	};
}

const s = (msVal?: number) => (msVal === undefined ? "—" : `${(msVal / 1000).toFixed(1)} s`);
console.log(`model ${MODEL} @ ${BASE}, reasoning ${REASONING}, ${RUNS} runs per table size\n`);
for (const players of [2, 5]) {
	for (let i = 0; i < RUNS; i++) {
		try {
			const r = await round(players);
			console.log(
				`${players} Players · run ${i + 1}: close → first word ${s(r.closeToFirstWord)}  (resolve: first byte ${s(r.resolveFirstByte)}, first tool ${s(r.resolveFirstTool)}, done ${s(r.resolveEnd)}, ${r.checks} checks, ${r.resolveReasoningTokens ?? "?"} reasoning tok; narrate: first word +${s(r.narrateFirstContent)})  narration ${r.words} words in ${r.narrationSec.toFixed(1)} s${r.narrationTokPerSec ? ` ≈ ${r.narrationTokPerSec.toFixed(0)} tok/s` : ""}`,
			);
		} catch (e) {
			console.log(`${players} Players · run ${i + 1}: FAILED ${(e as Error).message}`);
		}
	}
}
console.log("\nFeed the medians into the prototype knobs: 'base wait' ≈ 2-Player value, 'extra per Player' ≈ (5P − 2P) / 3, streaming speed = tok/s.");
