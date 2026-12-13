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
import { Parchment } from "@gardiens/ui/components/frame";
import { Input } from "@gardiens/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";

import {
	BACKGROUND_PAGES,
	CLASS_PAGES,
	fr,
	SPECIES_PAGES,
} from "@/lib/character-text";
import { trpc } from "@/utils/trpc";

import { Choice, PageProgress } from "./choice";
import { ProfileFields } from "./profile-fields";

const STEPS = ["background", "class", "species", "name", "backstory"] as const;

/** The gamebook's page: ornate parchment, centred, narrow enough to read. */
export function GamebookPage({ children }: { children: ReactNode }) {
	return (
		<main className="screen-enter mx-auto w-full max-w-[44rem] px-3 py-6 sm:px-4 sm:py-8">
			<Parchment
				variant="ornate"
				className="px-[1.1rem] py-7 sm:px-12 sm:py-10"
			>
				{children}
			</Parchment>
		</main>
	);
}

/** Cinzel page title followed by the parchment divider. */
function PageTitle({ children }: { children: ReactNode }) {
	return (
		<>
			<h1 className="text-2xl leading-tight sm:text-3xl">{children}</h1>
			<div aria-hidden="true" className="divider">
				<span>❦</span>
			</div>
		</>
	);
}

/** Shown when `/characters/new` is opened without a Campaign. */
export function NoCampaign() {
	return (
		<GamebookPage>
			<PageTitle>Aucune Campagne indiquée</PageTitle>
		</GamebookPage>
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
			<GamebookPage>
				<PageTitle>Je veux jouer tout de suite</PageTitle>
				<div className="space-y-5">
					<p className="reading">
						Choisissez un personnage prêt à jouer, rebaptisez-le, puis écrivez
						son histoire sur la fiche.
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
									<CardTitle className="text-base">
										{r.suggestedName} : {fr("class", r.build.classIds[0] ?? "")}
									</CardTitle>
								</CardHeader>
								<CardContent className="space-y-3">
									<p className="text-muted-foreground">
										{fr("species", r.build.speciesId)},{" "}
										{fr("background", r.build.backgroundId)}
									</p>
									<Button
										size="lg"
										className="px-4"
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
					<Button
						variant="link"
						className="px-0 text-base"
						onClick={() => setSkipOpen(false)}
					>
						Retour au récit
					</Button>
				</div>
			</GamebookPage>
		);
	}

	return (
		<GamebookPage>
			<header className="mb-6">
				<PageProgress current={step + 1} total={STEPS.length} />
			</header>

			{current === "background" && (
				<section>
					<PageTitle>Votre vie d'avant</PageTitle>
					<div className="choices">
						{BACKGROUNDS.map((b, i) => (
							<Choice
								key={b.id}
								number={i + 1}
								selected={backgroundId === b.id}
								onPick={() => setBackgroundId(b.id)}
								text={BACKGROUND_PAGES[b.id] ?? ""}
								title={fr("background", b.id)}
								detail={b.skills.map((s) => fr("skill", s)).join(", ")}
							/>
						))}
					</div>
				</section>
			)}
			{current === "class" && (
				<section>
					<PageTitle>Une bête vous attaque. Que faites-vous&nbsp;?</PageTitle>
					<div className="choices">
						{CLASSES.map((c, i) => (
							<Choice
								key={c.id}
								number={i + 1}
								selected={classId === c.id}
								onPick={() => setClassId(c.id)}
								text={CLASS_PAGES[c.id] ?? ""}
								title={fr("class", c.id)}
								detail={`dé de vie d${c.hitDie}, sauvegardes ${c.savingThrows.map((a) => fr("ability", a)).join(" et ")}`}
							/>
						))}
					</div>
				</section>
			)}
			{current === "species" && (
				<section>
					<PageTitle>Qui êtes-vous&nbsp;?</PageTitle>
					<div className="choices">
						{SPECIES.map((s, i) => (
							<Choice
								key={s.id}
								number={i + 1}
								selected={speciesId === s.id}
								onPick={() => setSpeciesId(s.id)}
								text={SPECIES_PAGES[s.id] ?? ""}
								title={fr("species", s.id)}
								detail={
									s.id === "human"
										? "un don d'origine en plus"
										: "trait d'espèce"
								}
							/>
						))}
					</div>
				</section>
			)}
			{current === "name" && (
				<section className="mb-8">
					<PageTitle>Comment vous appelle-t-on ?</PageTitle>
					<ProfileFields
						profile={profile}
						onChange={setProfile}
						only="identity"
					/>
				</section>
			)}
			{current === "backstory" && (
				<section className="mb-8 space-y-4">
					<PageTitle>Votre histoire</PageTitle>
					<p className="reading">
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

			<nav aria-label="Pages" className="flex flex-wrap items-center gap-3">
				{step > 0 && (
					<Button
						variant="outline"
						size="lg"
						className="px-5"
						onClick={() => setStep(step - 1)}
					>
						Précédent
					</Button>
				)}
				{step < STEPS.length - 1 ? (
					<Button
						size="lg"
						className="px-5"
						disabled={!ready}
						onClick={() => setStep(step + 1)}
					>
						Suivant
					</Button>
				) : (
					<Button
						size="lg"
						className="px-5"
						disabled={create.isPending}
						onClick={finish}
					>
						Voir ma fiche
					</Button>
				)}
				<span className="hidden flex-1 sm:block" />
				<Button
					variant="link"
					className="px-0 text-base"
					onClick={() => setSkipOpen(true)}
				>
					Je veux jouer tout de suite
				</Button>
			</nav>
		</GamebookPage>
	);
}
