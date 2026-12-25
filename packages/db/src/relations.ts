import { defineRelations } from "drizzle-orm";

import * as schema from "./schema";

export const relations = {
	...defineRelations(schema, (r) => ({
		adventure: {
			character: r.one.character({
				from: r.adventure.characterId,
				to: r.character.id,
				optional: false,
			}),
			chapters: r.many.chapter({
				from: r.adventure.id,
				to: r.chapter.adventureId,
			}),
		},
	})),
	...schema.authRelations,
};
