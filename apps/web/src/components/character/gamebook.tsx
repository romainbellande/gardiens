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
import { Link, useNavigate } from "@tanstack/react-router";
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
function GamebookPage({ children }: { children: ReactNode }) {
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

/** A gamebook page offering one Choice per item; `describe` words each. */
function ChoicePage<T extends { id: string }>(props: {
	title: ReactNode;
	items: readonly T[];
	selectedId: string;
	onPick: (id: string) => void;
	describe: (item: T) => { title: string; text: string; detail: string };
}) {
	return (
		<section>
			<PageTitle>{props.title}</PageTitle>
			<div className="choices">
				{props.items.map((item, i) => (
					<Choice
						key={item.id}
						number={i + 1}
						selected={props.selectedId === item.id}
						onPick={() => props.onPick(item.id)}
						{...props.describe(item)}
					/>
				))}
			</div>
		</section>
	);
}

/** Shown when `/characters/new` is opened without a Campaign. */
export function NoCampaign() {
	return (
		<GamebookPage>
			<PageTitle>Aucune Campagne indiquée</PageTitle>
			<p className="reading mb-6">
				Un personnage naît toujours dans une Campagne. Ouvrez la Campagne depuis
				le tableau de bord pour créer le vôtre.
			</p>
			<Link to="/dashboard" className="underline">
				Retour au tableau de bord
			</Link>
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
				<ChoicePage
					title="Votre vie d'avant"
					items={BACKGROUNDS}
					selectedId={backgroundId}
					onPick={setBackgroundId}
					describe={(b) => ({
						title: fr("background", b.id),
						text: BACKGROUND_PAGES[b.id] ?? "",
						detail: b.skills.map((s) => fr("skill", s)).join(", "),
					})}
				/>
			)}
			{current === "class" && (
				<ChoicePage
					title={<>Une bête vous attaque. Que faites-vous&nbsp;?</>}
					items={CLASSES}
					selectedId={classId}
					onPick={setClassId}
					describe={(c) => ({
						title: fr("class", c.id),
						text: CLASS_PAGES[c.id] ?? "",
						detail: `dé de vie d${c.hitDie}, sauvegardes ${c.savingThrows.map((a) => fr("ability", a)).join(" et ")}`,
					})}
				/>
			)}
			{current === "species" && (
				<ChoicePage
					title={<>Qui êtes-vous&nbsp;?</>}
					items={SPECIES}
					selectedId={speciesId}
					onPick={setSpeciesId}
					describe={(s) => ({
						title: fr("species", s.id),
						text: SPECIES_PAGES[s.id] ?? "",
						detail:
							s.id === "human" ? "un don d'origine en plus" : "trait d'espèce",
					})}
				/>
			)}
			{current === "name" && (
				<section className="mb-8">
					<PageTitle>Comment vous appelle-t-on&nbsp;?</PageTitle>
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

			<div className="flex flex-wrap items-center gap-3">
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
			</div>
		</GamebookPage>
	);
}
