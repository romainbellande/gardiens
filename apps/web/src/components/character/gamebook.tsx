import {
	BACKGROUNDS,
	type CharacterBuild,
	type CharacterProfile,
	CLASSES,
	EMPTY_PROFILE,
	READY_MADE,
	recommendedBuild,
	SPECIES,
	validateBuild,
} from "@gardiens/rules";
import { Button } from "@gardiens/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@gardiens/ui/components/card";
import { Input } from "@gardiens/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import {
	BACKGROUND_PAGES,
	CLASS_PAGES,
	fr,
	SPECIES_PAGES,
} from "@/lib/character-text";
import { trpc } from "@/utils/trpc";

import { ProfileFields } from "./profile-fields";

const STEPS = ["background", "class", "species", "name", "backstory"] as const;

/** Background, class and species answers read like Choices in a Narration. */
function Choice(props: {
	title: string;
	text: string;
	detail: string;
	selected: boolean;
	onPick: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={props.selected}
			onClick={props.onPick}
			className={`w-full border p-3 text-left ${props.selected ? "border-foreground" : "ring-foreground/10 border-transparent ring-1"}`}
		>
			<span className="block font-medium">{props.text}</span>
			<span className="text-muted-foreground block">
				{props.title} : {props.detail}
			</span>
		</button>
	);
}

export function Gamebook({ campaignId }: { campaignId: string }) {
	const navigate = useNavigate();
	const [step, setStep] = useState(0);
	const [backgroundId, setBackgroundId] = useState("");
	const [classId, setClassId] = useState("");
	const [speciesId, setSpeciesId] = useState("");
	const [profile, setProfile] = useState<CharacterProfile>(EMPTY_PROFILE);
	const [skipOpen, setSkipOpen] = useState(false);
	const [readyName, setReadyName] = useState("");

	const goToSheet = (id: string) =>
		navigate({ to: "/characters/$id", params: { id } });
	const create = useMutation(
		trpc.character.create.mutationOptions({
			onSuccess: (c) => goToSheet(c.id),
			onError: (e) => toast.error(e.message),
		}),
	);
	const adopt = useMutation(
		trpc.character.adoptReadyMade.mutationOptions({
			onSuccess: (c) => goToSheet(c.id),
			onError: (e) => toast.error(e.message),
		}),
	);

	const current = STEPS[step];
	const ready =
		(current === "background" && backgroundId) ||
		(current === "class" && classId) ||
		(current === "species" && speciesId) ||
		(current === "name" && profile.name.trim() && profile.pronoun) ||
		current === "backstory";

	const finish = () => {
		const build: CharacterBuild = recommendedBuild(
			classId,
			backgroundId,
			speciesId,
		);
		if (validateBuild(build).length)
			return toast.error("Les choix ne forment pas un personnage valide");
		create.mutate({ campaignId, build, profile });
	};

	if (skipOpen) {
		return (
			<div className="mx-auto max-w-2xl space-y-4 p-6">
				<h1 className="text-2xl font-bold">Je veux jouer tout de suite</h1>
				<p>
					Choisissez un personnage prêt à jouer, rebaptisez-le, puis écrivez son
					histoire sur la fiche.
				</p>
				<Input
					aria-label="Nom du personnage"
					placeholder="Nom du personnage"
					value={readyName}
					maxLength={60}
					onChange={(e) => setReadyName(e.target.value)}
				/>
				<div className="grid gap-3 sm:grid-cols-2">
					{READY_MADE.map((r) => (
						<Card key={r.id}>
							<CardHeader>
								<CardTitle>
									{r.suggestedName} : {fr("class", r.build.classIds[0] ?? "")}
								</CardTitle>
							</CardHeader>
							<CardContent className="space-y-2">
								<p>
									{fr("species", r.build.speciesId)},{" "}
									{fr("background", r.build.backgroundId)}
								</p>
								<Button
									disabled={!readyName.trim() || adopt.isPending}
									onClick={() =>
										adopt.mutate({
											campaignId,
											readyMadeId: r.id,
											name: readyName.trim(),
										})
									}
								>
									Jouer ce personnage
								</Button>
							</CardContent>
						</Card>
					))}
				</div>
				<Button variant="link" onClick={() => setSkipOpen(false)}>
					Retour au récit
				</Button>
			</div>
		);
	}

	return (
		<div className="mx-auto max-w-2xl space-y-6 p-6">
			<p className="text-muted-foreground">
				Page {step + 1} sur {STEPS.length}
			</p>

			{current === "background" && (
				<section className="space-y-3">
					<h1 className="text-2xl font-bold">Votre vie d'avant</h1>
					{BACKGROUNDS.map((b) => (
						<Choice
							key={b.id}
							selected={backgroundId === b.id}
							onPick={() => setBackgroundId(b.id)}
							text={BACKGROUND_PAGES[b.id] ?? ""}
							title={fr("background", b.id)}
							detail={b.skills.map((s) => fr("skill", s)).join(", ")}
						/>
					))}
				</section>
			)}
			{current === "class" && (
				<section className="space-y-3">
					<h1 className="text-2xl font-bold">
						Une bête vous attaque. Que faites-vous ?
					</h1>
					{CLASSES.map((c) => (
						<Choice
							key={c.id}
							selected={classId === c.id}
							onPick={() => setClassId(c.id)}
							text={CLASS_PAGES[c.id] ?? ""}
							title={fr("class", c.id)}
							detail={`dé de vie d${c.hitDie}, sauvegardes ${c.savingThrows.map((a) => fr("ability", a)).join(" et ")}`}
						/>
					))}
				</section>
			)}
			{current === "species" && (
				<section className="space-y-3">
					<h1 className="text-2xl font-bold">Qui êtes-vous ?</h1>
					{SPECIES.map((s) => (
						<Choice
							key={s.id}
							selected={speciesId === s.id}
							onPick={() => setSpeciesId(s.id)}
							text={SPECIES_PAGES[s.id] ?? ""}
							title={fr("species", s.id)}
							detail={
								s.id === "human" ? "un don d'origine en plus" : "trait d'espèce"
							}
						/>
					))}
				</section>
			)}
			{current === "name" && (
				<section className="space-y-3">
					<h1 className="text-2xl font-bold">Comment vous appelle-t-on ?</h1>
					<ProfileFields
						profile={profile}
						onChange={setProfile}
						only="identity"
					/>
				</section>
			)}
			{current === "backstory" && (
				<section className="space-y-3">
					<h1 className="text-2xl font-bold">Votre histoire</h1>
					<p>
						Quelques lignes suffisent : le MJ en fera votre récit. Vous pourrez
						tout modifier sur la fiche.
					</p>
					<ProfileFields
						profile={profile}
						onChange={setProfile}
						only="backstory"
					/>
				</section>
			)}

			<div className="flex gap-3">
				{step > 0 && (
					<Button variant="outline" onClick={() => setStep(step - 1)}>
						Précédent
					</Button>
				)}
				{step < STEPS.length - 1 ? (
					<Button disabled={!ready} onClick={() => setStep(step + 1)}>
						Suivant
					</Button>
				) : (
					<Button disabled={create.isPending} onClick={finish}>
						Voir ma fiche
					</Button>
				)}
			</div>
			<Button variant="link" onClick={() => setSkipOpen(true)}>
				Je veux jouer tout de suite
			</Button>
		</div>
	);
}
