import { BACKGROUNDS, CLASSES } from "@gardiens/api/srd";
import { useState } from "react";

import { type Option, OptionList } from "@/components/option-list";
import type { CharacterDraft } from "@/lib/character-draft";
import type { StoryQuestion } from "@/lib/characters";
import type { StepFormProps } from "./step-form";

type PickSection = "race" | "class" | "background";

const MISSING: Record<PickSection, string> = {
	race: "Choisissez un peuple pour continuer.",
	class: "Choisissez une classe pour continuer.",
	background: "Choisissez un historique pour continuer.",
};

/** One option among those of the race, class or background. */
export function PickForm({
	section,
	lore,
	draft,
	save,
	...form
}: StepFormProps & { section: PickSection }) {
	const options: Option<string>[] = {
		race: () =>
			lore.races.map(({ name, description }) => ({
				value: name,
				label: name,
				description,
			})),
		class: () => toOptions(CLASSES),
		background: () => toOptions(BACKGROUNDS),
	}[section]();

	return (
		<OptionForm
			name={section}
			labelledBy="question"
			options={options}
			initial={draft[section]}
			missing={MISSING[section]}
			// The value comes from the options above.
			onPick={(value) => save({ [section]: value } as Partial<CharacterDraft>)}
			{...form}
		/>
	);
}

/** What the Player would do in one scene of the story. */
export function StoryForm({
	question,
	draft,
	save,
	...form
}: StepFormProps & { question: StoryQuestion }) {
	return (
		<div className="flex flex-col gap-6">
			<h2 id="answers" className="text-xl font-medium">
				Que faites-vous ?
			</h2>
			<OptionForm
				name={question.key}
				labelledBy="answers"
				options={question.answers.map(({ key, text }) => ({
					value: key,
					label: text,
				}))}
				initial={draft.answers?.[question.key]}
				missing="Décidez de ce que vous faites pour continuer."
				onPick={(answer) =>
					save({ answers: { ...draft.answers, [question.key]: answer } })
				}
				{...form}
			/>
		</div>
	);
}

function OptionForm({
	name,
	labelledBy,
	options,
	initial,
	missing,
	onPick,
	onDone,
	actions,
}: {
	name: string;
	labelledBy: string;
	options: Option<string>[];
	initial: string | undefined;
	/** What to say to a Player who picked nothing. */
	missing: string;
	onPick: (value: string) => void;
} & Pick<StepFormProps, "onDone" | "actions">) {
	const [value, setValue] = useState(initial);
	const [error, setError] = useState<string>();

	return (
		<form
			noValidate
			className="flex flex-col gap-8"
			onSubmit={(event) => {
				event.preventDefault();
				if (value) {
					onDone();
					return;
				}
				setError(missing);
				event.currentTarget
					.querySelector<HTMLInputElement>("input[type=radio]")
					?.focus();
			}}
		>
			<OptionList
				name={name}
				labelledBy={labelledBy}
				options={options}
				value={value}
				error={error}
				onChange={(picked) => {
					setValue(picked);
					setError(undefined);
					onPick(picked);
				}}
			/>
			{actions}
		</form>
	);
}

function toOptions(
	table: Record<string, { label: string; description: string }>,
): Option<string>[] {
	return Object.entries(table).map(([value, texts]) => ({ value, ...texts }));
}
