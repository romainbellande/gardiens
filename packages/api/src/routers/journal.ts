import { JOURNAL_FOLDER } from "@gardiens/lore";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { protectedProcedure, router } from "../index";
import { memberOf } from "./campaign";

const idInput = z.object({ campaignId: z.string().min(1) });

/**
 * The Journal as Players read it (ADR 0003): only the Game Master's Journal Entries, with title,
 * summary and body. Frontmatter, `about` targets and every non-Journal Lore Entry stay server-side.
 */
export const journalRouter = router({
	/** Entry titles plus the Lore commit they were read at, so clients can swap content on a new one. */
	list: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
		await memberOf(ctx, input.campaignId);
		const [entries, commit] = await Promise.all([
			ctx.campaignLore.listEntries(input.campaignId),
			ctx.campaignLore.head(input.campaignId),
		]);
		return {
			commit,
			entries: entries
				.filter((e) => e.folder === JOURNAL_FOLDER)
				.map((e) => ({ path: e.path, title: e.title, summary: e.summary })),
		};
	}),

	read: protectedProcedure
		.input(idInput.extend({ path: z.string().min(1).max(300) }))
		.query(async ({ ctx, input }) => {
			await memberOf(ctx, input.campaignId);
			if (!input.path.startsWith(`${JOURNAL_FOLDER}/`))
				throw new TRPCError({ code: "NOT_FOUND", message: "Entry not found" });
			const entry = await ctx.campaignLore
				.readEntry(input.campaignId, input.path)
				.catch(() => {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Entry not found",
					});
				});
			return { title: entry.frontmatter.title, body: entry.body };
		}),
});
