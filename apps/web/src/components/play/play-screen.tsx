import { Button } from "@gardiens/ui/components/button";
import { Parchment } from "@gardiens/ui/components/frame";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useIsDesktop } from "@/lib/use-desktop";
import { trpc } from "@/utils/trpc";

import { ActionBar, CloseRoundButton } from "./action-bar";
import { JournalPanel } from "./journal-panel";
import { PartyDots, PartyPanel } from "./party-panel";
import { RoundLog } from "./round-log";
import { RoundTimer } from "./round-timer";
import { SheetPanel } from "./sheet-panel";
import { StatusBanner } from "./status-banner";
import { TabList, TabPanel } from "./tabs";
import type { PlayState } from "./types";

/** The Table polls this often: Ready states, the streamed Narration and the Timer all come with it. */
const POLL_MS = 1_500;

type PhoneTab = "recit" | "journal" | "fiche";
type SideTab = "journal" | "fiche";

function SidePanel({ state }: { state: PlayState }) {
	const [tab, setTab] = useState<SideTab>("journal");
	return (
		<Parchment
			variant="ornate"
			className="flex min-h-0 flex-1 flex-col px-4 py-3"
		>
			<TabList
				label="Journal et fiche"
				value={tab}
				onChange={setTab}
				tabs={[
					{ id: "journal", label: "Journal" },
					{ id: "fiche", label: "Fiche" },
				]}
			/>
			<TabPanel id={tab} className="mt-3 min-h-0 flex-1 overflow-y-auto">
				{tab === "journal" ? (
					<JournalPanel campaignId={state.campaignId} />
				) : (
					<SheetPanel characterId={state.me?.characterId ?? null} />
				)}
			</TabPanel>
		</Parchment>
	);
}

/** Variant B, « Table »: Party and Timer on the left, the Round log with its Action bar, Journal and Fiche on the right. */
function DesktopTable({
	state,
	fetchedAt,
}: {
	state: PlayState;
	fetchedAt: number;
}) {
	return (
		<div className="grid h-full min-h-0 grid-cols-[16rem_minmax(0,1fr)_21rem] gap-3 p-3">
			<aside
				aria-label="Groupe et minuteur"
				className="grid content-start gap-3 overflow-y-auto"
			>
				<RoundTimer state={state} fetchedAt={fetchedAt} />
				<CloseRoundButton state={state} className="min-h-11" />
				<PartyPanel party={state.party} />
			</aside>
			<section aria-label="Table" className="flex min-h-0 flex-col gap-2">
				<RoundLog state={state} />
				<StatusBanner state={state} />
				<Parchment className="px-4 py-3">
					<ActionBar state={state} />
				</Parchment>
			</section>
			<aside aria-label="Journal et fiche" className="flex min-h-0 flex-col">
				<SidePanel state={state} />
			</aside>
		</div>
	);
}

/** On phones the same Table folds into Récit / Journal / Fiche tabs and an « Agir » sheet. */
function PhoneTable({
	state,
	fetchedAt,
}: {
	state: PlayState;
	fetchedAt: number;
}) {
	const [tab, setTab] = useState<PhoneTab>("recit");
	const [acting, setActing] = useState(false);
	const [seen, setSeen] = useState(state.currentRound);
	useEffect(() => {
		if (tab === "recit") setSeen(state.currentRound);
	}, [tab, state.currentRound]);
	const unread = tab !== "recit" && state.currentRound !== seen;

	useEffect(() => {
		if (!acting) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setActing(false);
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [acting]);

	return (
		<div className="flex h-full min-h-0 flex-col">
			<div className="flex items-center justify-between gap-3 border-b px-3 py-2">
				<RoundTimer state={state} fetchedAt={fetchedAt} compact />
				<PartyDots party={state.party} />
			</div>
			<TabList
				label="Sections"
				value={tab}
				onChange={setTab}
				className="border-b"
				tabs={[
					{ id: "recit", label: "Récit", badge: unread },
					{ id: "journal", label: "Journal" },
					{ id: "fiche", label: "Fiche" },
				]}
			/>
			<TabPanel
				id={tab}
				className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 pb-24"
			>
				{tab === "recit" && (
					<>
						<details className="frame-restrained p-2">
							<summary className="font-display min-h-11 cursor-pointer leading-[2.75rem]">
								Groupe
							</summary>
							<PartyPanel party={state.party} />
						</details>
						<RoundLog state={state} />
						<StatusBanner state={state} />
					</>
				)}
				{tab === "journal" && (
					<Parchment className="px-4 py-3">
						<JournalPanel campaignId={state.campaignId} />
					</Parchment>
				)}
				{tab === "fiche" && (
					<Parchment className="px-4 py-3">
						<SheetPanel characterId={state.me?.characterId ?? null} />
					</Parchment>
				)}
			</TabPanel>
			<div className="bg-background fixed inset-x-0 bottom-0 border-t p-3">
				<Button
					type="button"
					className="min-h-11 w-full"
					aria-haspopup="dialog"
					aria-expanded={acting}
					onClick={() => setActing(true)}
				>
					Agir
				</Button>
			</div>
			{acting && (
				<div
					role="dialog"
					aria-modal="true"
					aria-label="Agir"
					className="bg-background fixed inset-x-0 bottom-0 z-20 grid max-h-[85svh] gap-3 overflow-y-auto border-t p-4"
				>
					<Parchment className="px-4 py-3">
						<ActionBar state={state} withClose />
					</Parchment>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={() => setActing(false)}
					>
						Fermer
					</Button>
				</div>
			)}
		</div>
	);
}

/** The Player play screen (`/campaigns/$campaignId/play`): the synchronous Round on the Table. */
export function PlayScreen({ campaignId }: { campaignId: string }) {
	const isDesktop = useIsDesktop();
	const query = useQuery(
		trpc.round.state.queryOptions({ campaignId }, { refetchInterval: POLL_MS }),
	);
	if (query.isError && !query.data)
		return <p className="p-4">Campagne introuvable.</p>;
	if (!query.data) return <p className="p-4">Chargement…</p>;
	const Table = isDesktop ? DesktopTable : PhoneTable;
	return (
		<main className="h-full min-h-0">
			<h1 className="sr-only">{query.data.name}</h1>
			<Table state={query.data} fetchedAt={query.dataUpdatedAt} />
		</main>
	);
}
