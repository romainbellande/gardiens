import type { Sheet } from "@gardiens/api/character";
import { ABILITIES, ABILITY_KEYS, SKILLS, type Skill } from "@gardiens/api/srd";

import type { Hero } from "@/lib/adventures";
import { formatDice, formatModifier } from "@/lib/format";

/** What a Character is worth in the rules. */
export function CharacterSheet({
	sheet,
	hero,
	headingRef,
}: {
	sheet: Sheet;
	/** Their state in an Adventure, if this is about one. */
	hero?: Hero;
	headingRef?: React.Ref<HTMLHeadingElement>;
}) {
	return (
		<div className="flex flex-col gap-8">
			<section className="flex flex-col gap-3">
				<h2
					ref={headingRef}
					tabIndex={-1}
					className="text-2xl font-medium outline-none"
				>
					Caractéristiques
				</h2>
				<p className="max-w-measure text-muted-foreground text-base/relaxed">
					Le modificateur s’ajoute au dé, ou s’en retranche, quand vous tentez
					quelque chose de risqué.
				</p>
				<table className="w-full text-left tabular-nums">
					<thead>
						<tr className="text-muted-foreground border-b text-sm">
							<th scope="col" className="py-2 font-normal">
								Caractéristique
							</th>
							<th scope="col" className="py-2 text-right font-normal">
								Valeur
							</th>
							<th scope="col" className="py-2 pl-4 text-right font-normal">
								Modificateur
							</th>
						</tr>
					</thead>
					<tbody className="divide-y border-b">
						{ABILITY_KEYS.map((ability) => {
							const { score, modifier } = sheet.abilities[ability];
							return (
								<tr key={ability}>
									<th scope="row" className="py-2.5 font-medium">
										{ABILITIES[ability]}
									</th>
									<td className="py-2.5 text-right">{score}</td>
									<td className="py-2.5 pl-4 text-right font-medium">
										{formatModifier(modifier)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</section>
			<dl className="grid grid-cols-2 gap-6">
				{hero ? (
					<HeroDetails hero={hero} />
				) : (
					<Detail label="Points de vie">{sheet.hitPoints}</Detail>
				)}
				<Detail label="Bonus de maîtrise">
					{formatModifier(sheet.proficiencyBonus)}
				</Detail>
			</dl>
			<section className="flex flex-col gap-3">
				<h2 className="text-2xl font-medium">Compétences</h2>
				<p className="max-w-measure text-muted-foreground text-base/relaxed">
					Le bonus de maîtrise s’ajoute aussi au dé quand vous utilisez l’une
					d’elles.
				</p>
				<ul className="flex flex-wrap gap-2">
					{sortSkills(sheet.skills).map((skill) => (
						<li key={skill} className="bg-secondary px-3 py-1.5 font-medium">
							{SKILLS[skill].label}
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}

/** What a fight would start with, for a list of details. */
export function HeroDetails({
	hero: {
		hitPoints,
		maxHitPoints,
		armourClass,
		attackBonus,
		damage,
		damageBonus,
	},
}: {
	hero: Hero;
}) {
	return (
		<>
			<Detail label="Points de vie">
				{hitPoints} sur {maxHitPoints}
			</Detail>
			<Detail label="Classe d’armure">{armourClass}</Detail>
			<Detail label="Attaque">{formatModifier(attackBonus)}</Detail>
			<Detail label="Dégâts">{formatDice(damage, damageBonus)}</Detail>
		</>
	);
}

/** The past the Player gave their Character. */
export function Backstory({ text }: { text: string }) {
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-2xl font-medium">Son passé</h2>
			<p className="text-story max-w-measure font-serif wrap-anywhere whitespace-pre-line">
				{text}
			</p>
		</section>
	);
}

/** In the alphabetical order of their French names. */
export function sortSkills(skills: readonly Skill[]) {
	return skills.toSorted((a, b) =>
		SKILLS[a].label.localeCompare(SKILLS[b].label, "fr"),
	);
}

function Detail({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="font-heading text-xl font-medium tabular-nums">
				{children}
			</dd>
		</div>
	);
}
