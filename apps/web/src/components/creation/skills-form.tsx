import type { AppRouter } from "@gardiens/api/routers/index";
import {
	type Background,
	type Class,
	SKILLS,
	type Skill,
} from "@gardiens/api/srd";
import { cn } from "@gardiens/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";

import { sortSkills } from "@/components/character-sheet";
import { OptionCard } from "@/components/option-list";
import { RULES_QUERY, RulesAnswer } from "@/components/rules-answer";
import { formatList } from "@/lib/format";
import { trpc } from "@/utils/trpc";
import type { StepFormProps } from "./step-form";

type SkillChoice = inferRouterOutputs<AppRouter>["character"]["skillChoice"];
type Picks = { class: Class; background: Background };

/** The skills the class teaches, once the server has said which. */
export function SkillsForm(props: StepFormProps & { picks: Picks }) {
	const query = useQuery({
		...trpc.character.skillChoice.queryOptions(props.picks),
		...RULES_QUERY,
	});

	return (
		<div className="flex flex-col gap-8">
			<RulesAnswer
				query={query}
				texts={{
					loading: "Recherche de ce que votre classe enseigne…",
					ready: "Les compétences sont prêtes.",
					failed: "Les compétences n’ont pas pu être chargées",
				}}
			>
				{(choice, focusRef) => (
					<SkillPicker {...props} choice={choice} focusRef={focusRef} />
				)}
			</RulesAnswer>
			{!query.data && <div>{props.wayBack}</div>}
		</div>
	);
}

function SkillPicker({
	picks,
	choice: { count, options, backgroundSkills },
	draft,
	save,
	onDone,
	actions,
	focusRef,
}: StepFormProps & {
	picks: Picks;
	choice: SkillChoice;
	focusRef: (element: HTMLElement | null) => void;
}) {
	const [picked, setPicked] = useState<Skill[]>(
		// The Player may have changed class or background since.
		() =>
			draft.skills?.picked
				.filter((skill) => options.includes(skill))
				.slice(0, count) ?? [],
	);
	const [hasError, setHasError] = useState(false);
	const missing = count - picked.length;

	const keep = (skills: Skill[]) =>
		save({
			skills: { ...picks, picked: skills, missing: count - skills.length },
		});

	return (
		<form
			noValidate
			className="flex flex-col gap-8"
			onSubmit={(event) => {
				event.preventDefault();
				if (missing === 0) {
					keep(picked);
					onDone();
					return;
				}
				setHasError(true);
				event.currentTarget
					.querySelector<HTMLInputElement>("input:not(:checked)")
					?.focus();
			}}
		>
			<p
				ref={focusRef}
				tabIndex={-1}
				className="max-w-measure text-base/relaxed outline-none"
			>
				Votre historique vous donne déjà{" "}
				<strong className="font-semibold">
					{formatList(
						sortSkills(backgroundSkills).map((skill) => SKILLS[skill].label),
					)}
				</strong>
				. Votre classe vous en apprend {count} de plus, à choisir ci-dessous.
			</p>
			<fieldset
				aria-describedby="skills-count"
				className="flex min-w-0 flex-col gap-3"
			>
				<legend className="sr-only">{count} compétences à choisir</legend>
				<p
					id="skills-count"
					role="status"
					className={cn(
						"bg-background sticky top-0 z-10 py-2 font-medium",
						hasError && "text-destructive",
					)}
				>
					{countText(picked.length, count, hasError)}
				</p>
				<div className="grid gap-3 sm:grid-cols-2">
					{sortSkills(options).map((skill) => {
						const checked = picked.includes(skill);
						return (
							<OptionCard
								key={skill}
								type="checkbox"
								name="skills"
								option={{ value: skill, ...SKILLS[skill] }}
								checked={checked}
								disabled={!checked && missing === 0}
								onChange={() => {
									const skills = checked
										? picked.filter((other) => other !== skill)
										: [...picked, skill];
									setPicked(skills);
									setHasError(false);
									keep(skills);
								}}
							/>
						);
					})}
				</div>
			</fieldset>
			{actions}
		</form>
	);
}

function countText(picked: number, count: number, hasError: boolean) {
	if (picked === count)
		return `${count} sur ${count}. Pour changer d’avis, décochez-en une.`;
	const condition = hasError ? "Pour continuer, choisissez" : "Choisissez";
	return picked === 0
		? `${condition} ${count} compétences.`
		: `${picked} sur ${count}. ${condition}-en encore ${count - picked}.`;
}
