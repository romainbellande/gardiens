import type { Session } from "@gardiens/auth";
import type { Database } from "@gardiens/db";

import type { Dice } from "./dice";
import type { Lores } from "./lores";
import type { Rules } from "./rules";
import type { StoryModel } from "./story-model";

export type Context = {
	session: Session | null;
	db: Database;
	/** The Lore folder, read and checked. */
	lores: Lores;
	rules: Rules;
	storyModel: StoryModel;
	dice: Dice;
};
