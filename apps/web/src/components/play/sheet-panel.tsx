import { ABILITIES, frenchLabel } from "@gardiens/rules";
import { useQuery } from "@tanstack/react-query";

import { trpc } from "@/utils/trpc";

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** The Fiche tab: the Player's own Character sheet, read-only. */
export function SheetPanel({ characterId }: { characterId: string | null }) {
	const found = useQuery({
		...trpc.character.get.queryOptions({ id: characterId ?? "" }),
		enabled: characterId !== null,
	});
	if (!characterId)
		return <p className="italic">Vous n'avez pas de personnage.</p>;
	const c = found.data;
	if (!c) return <p>Chargement…</p>;
	const klass = frenchLabel("class", c.build.classIds[0] as string);
	return (
		<div lang="fr" className="grid gap-3">
			<div>
				<h3 className="text-xl">{c.profile.name}</h3>
				<p className="text-muted-foreground text-sm">
					{klass.found ? klass.label : ""} · niveau {c.sheet.level}
				</p>
			</div>
			<dl className="grid grid-cols-3 gap-2 text-center">
				<div className="frame-restrained p-2">
					<dt className="eyebrow">PV</dt>
					<dd className="tabular-nums">{c.sheet.hp}</dd>
				</div>
				<div className="frame-restrained p-2">
					<dt className="eyebrow">CA</dt>
					<dd className="tabular-nums">{c.sheet.ac}</dd>
				</div>
				<div className="frame-restrained p-2">
					<dt className="eyebrow">Maîtrise</dt>
					<dd className="tabular-nums">{signed(c.sheet.proficiencyBonus)}</dd>
				</div>
			</dl>
			<ul aria-label="Caractéristiques" className="grid grid-cols-2 gap-2">
				{ABILITIES.map((a) => {
					const label = frenchLabel("ability", a);
					return (
						<li key={a} className="flex justify-between">
							<span>{label.found ? label.label : a}</span>
							<span className="tabular-nums">
								{c.sheet.abilities[a]} ({signed(c.sheet.modifiers[a])})
							</span>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
