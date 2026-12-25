import type { CharacterDraft } from "@/lib/character-draft";
import type { Lore } from "@/lib/lores";

/** What the form of every step of the creation gets. */
export type StepFormProps = {
	lore: Lore;
	draft: CharacterDraft;
	/** Keeps what the Player just picked or wrote, before they submit the form. */
	save: (changes: Partial<CharacterDraft>) => void;
	/** Leads to the next step. */
	onDone: () => void;
	/** The submit button and the way back, for the end of the form. */
	actions: React.ReactNode;
	/** The way back alone, for while there is no form. */
	wayBack: React.ReactNode;
};
