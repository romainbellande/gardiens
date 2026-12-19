import { cn } from "@gardiens/ui/lib/utils";

import { CONDITION_LABELS, hpRatio } from "@/lib/play-ui";

import type { PartyMember } from "./types";

/** « prêt » or « réfléchit… »: the only thing Players learn about each other's Action. */
const readiness = (m: PartyMember) => (m.ready ? "prêt" : "réfléchit…");

/** « Mort », « Stable » or the death saving throws so far; nothing while the Character is up. */
function LifeLine({ m }: { m: PartyMember }) {
	if (m.life === "up") return null;
	if (m.life === "dead")
		return <p className="text-oxblood text-xs font-semibold">Mort</p>;
	if (m.life === "stable")
		return <p className="text-muted-foreground text-xs">Stable</p>;
	const s = m.deathSaves ?? { successes: 0, failures: 0 };
	return (
		<p className="text-oxblood text-xs">
			Mourant : {s.successes} succès, {s.failures} échecs
		</p>
	);
}

/** One card per Character: class, HP bar, death state, conditions and whether they are Ready. */
export function PartyPanel({ party }: { party: PartyMember[] }) {
	return (
		<ul aria-label="Groupe" className="grid gap-2">
			{party.map((m) => (
				<li
					key={m.characterId}
					className={cn(
						"frame-restrained grid gap-1.5 p-3",
						m.life === "dead" && "opacity-60",
					)}
				>
					<div className="flex items-baseline justify-between gap-2">
						<span className="font-display min-w-0 truncate tracking-wide">
							{m.name}
							{m.mine && <span className="text-muted-foreground"> (vous)</span>}
						</span>
						<span
							className={cn(
								"text-xs whitespace-nowrap",
								m.ready ? "text-gold-hi" : "text-muted-foreground",
							)}
						>
							{m.ready ? "✓ " : ""}
							{readiness(m)}
						</span>
					</div>
					<p className="text-muted-foreground text-xs">{m.className}</p>
					<div
						aria-hidden="true"
						className="bg-secondary h-2 w-full overflow-hidden rounded-sm"
					>
						<div
							className="bg-destructive h-full"
							style={{ width: `${hpRatio(m.hp, m.maxHp) * 100}%` }}
						/>
					</div>
					<p className="text-xs tabular-nums">
						PV {m.hp}/{m.maxHp}
					</p>
					<LifeLine m={m} />
					{m.conditions.length > 0 && (
						<ul className="flex flex-wrap gap-1">
							{m.conditions.map((c) => (
								<li
									key={c}
									className="border-border rounded-sm border px-1.5 text-xs"
								>
									{CONDITION_LABELS[c] ?? c}
								</li>
							))}
						</ul>
					)}
				</li>
			))}
		</ul>
	);
}

/** Phone top bar: one dot per Character, filled once Ready. */
export function PartyDots({ party }: { party: PartyMember[] }) {
	return (
		<ul aria-label="Groupe" className="flex gap-1.5">
			{party.map((m) => (
				<li
					key={m.characterId}
					title={`${m.name} : ${readiness(m)}`}
					role="img"
					aria-label={`${m.name} : ${readiness(m)}`}
					className={cn(
						"size-3 rotate-45 border",
						m.ready ? "bg-gold-hi border-gold-hi" : "border-border",
					)}
				/>
			))}
		</ul>
	);
}
