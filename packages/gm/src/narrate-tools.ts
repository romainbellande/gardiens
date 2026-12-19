import { z } from "zod";

import { ToolError } from "./state";
import { defineTool } from "./tools";

export const MIN_CHOICES = 2;
export const MAX_CHOICES = 4;

/** Ends the Narration and offers 2-4 Choices to each Character (issue #9). */
export const closeNarration = defineTool({
	name: "close_narration",
	description:
		"Call once, after the Narration text, to close it. Offer 2 to 4 Choices to every Character that is up. Choices are short French sentences in the Character's own first-person voice.",
	phases: ["narrate"],
	schema: z.object({
		choices: z
			.array(
				z.object({
					characterId: z.string().min(1).max(64),
					choices: z
						.array(z.string().trim().min(1).max(240))
						.min(MIN_CHOICES)
						.max(MAX_CHOICES),
				}),
			)
			.max(12),
	}),
	run(ctx, a) {
		const seen = new Set<string>();
		for (const entry of a.choices) {
			if (!ctx.activeIds.has(entry.characterId))
				throw new ToolError(
					`'${entry.characterId}' is not a Character of the Party`,
				);
			if (ctx.state.characters.find((c) => c.id === entry.characterId)?.dead)
				throw new ToolError(
					`'${entry.characterId}' is dead and has no Choices`,
				);
			if (seen.has(entry.characterId))
				throw new ToolError(`Choices for '${entry.characterId}' appear twice`);
			seen.add(entry.characterId);
		}
		const missing = ctx.state.characters
			.filter((c) => ctx.activeIds.has(c.id) && c.hp > 0 && !seen.has(c.id))
			.map((c) => c.id);
		if (missing.length > 0)
			throw new ToolError(
				`Offer ${MIN_CHOICES} to ${MAX_CHOICES} Choices to every Character that is up. Missing: ${missing.join(", ")}`,
			);
		ctx.choices = a.choices;
		return { closed: true };
	},
});
