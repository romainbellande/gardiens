// PROTOTYPE — throwaway (wayfinder ticket #19, "Player play screen").
// Three layouts of the Player's play screen, switchable via ?variant=A|B|C, playing a
// simulated Round loop (open → resolving → narrating → open, plus stuck) in memory.
// The knobs in the bottom bar flip the open questions: Round Timer on/off, whether picking
// a Choice makes you ready, a 3 s grace when everyone is ready, and who may retry a stuck GM.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { PrototypeSwitcher } from "@/components/prototype-switcher";
import { StatePanel } from "@/prototype/play-screen/pieces";
import { type Knobs, useRound } from "@/prototype/play-screen/sim";
import {
	name as nameA,
	VariantA,
} from "@/prototype/play-screen/variant-a-book";
import {
	name as nameB,
	VariantB,
} from "@/prototype/play-screen/variant-b-table";
import {
	name as nameC,
	VariantC,
} from "@/prototype/play-screen/variant-c-phone";

type Search = {
	variant: "A" | "B" | "C";
	timer: "on" | "off";
	confirm: Knobs["confirm"];
	grace: "0" | "3";
	retry: Knobs["retry"];
	host: "0" | "1";
};

export const Route = createFileRoute("/prototype/play-screen")({
	validateSearch: (s: Record<string, unknown>): Search => ({
		variant: s.variant === "B" || s.variant === "C" ? s.variant : "A",
		timer: s.timer === "off" ? "off" : "on",
		confirm: s.confirm === "button" ? "button" : "click",
		grace: String(s.grace) === "3" ? "3" : "0",
		retry: s.retry === "host" || s.retry === "author" ? s.retry : "anyone",
		host: String(s.host) === "1" ? "1" : "0",
	}),
	component: PlayScreenPrototype,
});

const VARIANTS = [
	{ key: "A", name: nameA },
	{ key: "B", name: nameB },
	{ key: "C", name: nameC },
];

function PlayScreenPrototype() {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const set = (p: Partial<Search>) =>
		navigate({ search: (s) => ({ ...s, ...p }), replace: true });
	const knobs: Knobs = useMemo(
		() => ({
			timer: search.timer === "on",
			confirm: search.confirm,
			grace: search.grace === "3",
			retry: search.retry,
			host: search.host === "1",
		}),
		[search.timer, search.confirm, search.grace, search.retry, search.host],
	);
	const round = useRound(knobs);
	const [showState, setShowState] = useState(false);
	const { s } = round;

	const sel = "bg-zinc-800 px-1";
	return (
		<div className="relative h-full min-h-0 overflow-auto">
			{search.variant === "A" && <VariantA round={round} />}
			{search.variant === "B" && <VariantB round={round} />}
			{search.variant === "C" && <VariantC round={round} />}
			{showState && <StatePanel round={round} />}

			{/* Simulated Party: click a name to flip it between ready and thinking */}
			<div className="fixed bottom-[5.5rem] left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-zinc-900/95 px-3 py-1 font-mono text-[11px] whitespace-nowrap text-zinc-300 shadow-xl">
				<span className="opacity-60">groupe simulé :</span>
				{s.others.map((o) => (
					<button
						key={o.name}
						type="button"
						onClick={() => round.toggleOther(o.name)}
						className={o.ready ? "text-emerald-400" : "text-zinc-400"}
					>
						{o.name} {o.ready ? "✓" : "…"}
					</button>
				))}
				<label className="flex items-center gap-1 border-l border-zinc-700 pl-2">
					<input
						type="checkbox"
						checked={s.autoOthers}
						onChange={(e) => round.setAutoOthers(e.target.checked)}
					/>
					auto
				</label>
				<button
					type="button"
					onClick={round.toggleFailNext}
					className={s.failNext ? "text-rose-400" : "hover:text-amber-400"}
				>
					{s.failNext
						? "⚡ prochain Resolve bloque"
						: "⚡ bloquer le prochain Resolve"}
				</button>
				<button
					type="button"
					onClick={round.reset}
					className="hover:text-amber-400"
				>
					↺
				</button>
			</div>

			<PrototypeSwitcher
				variants={VARIANTS}
				current={search.variant}
				onChange={(v) => set({ variant: v as Search["variant"] })}
				extra={
					<>
						<select
							className={sel}
							value={search.timer}
							onChange={(e) =>
								set({ timer: e.target.value as Search["timer"] })
							}
						>
							<option value="on">minuteur</option>
							<option value="off">sans minuteur</option>
						</select>
						<select
							className={sel}
							value={search.confirm}
							onChange={(e) =>
								set({ confirm: e.target.value as Search["confirm"] })
							}
						>
							<option value="click">Choix = prêt</option>
							<option value="button">Choix + « prêt »</option>
						</select>
						<select
							className={sel}
							value={search.grace}
							onChange={(e) =>
								set({ grace: e.target.value as Search["grace"] })
							}
						>
							<option value="0">clôture immédiate</option>
							<option value="3">clôture après 3 s</option>
						</select>
						<select
							className={sel}
							value={search.retry}
							onChange={(e) =>
								set({ retry: e.target.value as Search["retry"] })
							}
						>
							<option value="anyone">relance : tout joueur</option>
							<option value="host">relance : Hôte</option>
							<option value="author">relance : Auteur</option>
						</select>
						<label className="flex items-center gap-1 whitespace-nowrap">
							<input
								type="checkbox"
								checked={search.host === "1"}
								onChange={(e) => set({ host: e.target.checked ? "1" : "0" })}
							/>
							je suis l'Hôte
						</label>
						<button
							type="button"
							onClick={() => setShowState(!showState)}
							className="hover:text-amber-400"
						>
							{showState ? "état ▾" : "état ▸"}
						</button>
					</>
				}
			/>
		</div>
	);
}
