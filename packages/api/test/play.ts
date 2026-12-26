import type { Background, Class, Skill } from "../src/srd";
import { NEUTRAL_ANSWERS } from "./answers";
import type { setupApi } from "./setup";

export type Player = Awaited<
	ReturnType<Awaited<ReturnType<typeof setupApi>>["signIn"]>
>;

/** A key for something new to create. */
export const newKey = () => crypto.randomUUID().replaceAll("-", "");

/** A Character ready to play, in the Lore `la-mine-chantante`. */
export const createCharacter = (player: Player) =>
	player.character.create({
		key: newKey(),
		lore: "la-mine-chantante",
		race: "Orcs du puits",
		class: "srd-2024_monk" as Class,
		background: "srd-2024_soldier" as Background,
		answers: NEUTRAL_ANSWERS,
		classSkills: ["acrobatics", "stealth"] as Skill[],
		name: "Oudra",
		backstory: "La mine a pris son frère.",
	});

/** The Adventure once its generation has ended, well or not. */
export async function settled(player: Player, id: string) {
	for (;;) {
		const adventure = await player.adventure.get({ id });
		if (adventure.status !== "generating") return adventure;
		await Bun.sleep(5);
	}
}

type Adventure = Awaited<ReturnType<typeof settled>>;

/**
 * Plays the whole of `validReply()`, or of `openReply()`, from its first Event to one of
 * its Endings.
 */
export async function playTo(
	player: Player,
	adventure: Adventure,
	outcome: "victory" | "other" | "death",
) {
	let shown = adventure;
	for (const text of [
		"longez la grève.",
		"choix 1",
		"choix 1",
		outcome === "death" ? "choix 2" : "choix 1",
	]) {
		const { turn = 0, event } = shown.chapter ?? {};
		const choice = event?.choices.find((it) => it.text.endsWith(text));
		shown = await player.adventure.playTurn({
			id: adventure.id,
			turn,
			choice: choice?.id ?? "",
		});
	}
	return shown;
}
