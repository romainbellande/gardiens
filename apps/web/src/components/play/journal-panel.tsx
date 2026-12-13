import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";

import { type Inline, parseBlocks, parseInline } from "@/lib/play-ui";
import { trpc } from "@/utils/trpc";

/** Journal content refreshes this often; unchanged data re-renders nothing. */
const REFRESH_MS = 8_000;

function Inlines({
	text,
	onOpen,
}: {
	text: string;
	onOpen: (path: string) => void;
}) {
	const render = (n: Inline, key: number) => {
		switch (n.type) {
			case "strong":
				return <strong key={key}>{n.text}</strong>;
			case "em":
				return <em key={key}>{n.text}</em>;
			case "link":
				return (
					<button
						key={key}
						type="button"
						className="text-oxblood underline underline-offset-2"
						onClick={() => onOpen(n.path)}
					>
						{n.text}
					</button>
				);
			default:
				return <Fragment key={key}>{n.text}</Fragment>;
		}
	};
	return <>{parseInline(text).map(render)}</>;
}

/** An Entry's title and body only: frontmatter and paths never reach the page. */
function Entry({
	campaignId,
	path,
	onOpen,
	onBack,
}: {
	campaignId: string;
	path: string;
	onOpen: (path: string) => void;
	onBack: () => void;
}) {
	// Same key across refreshes: new commits swap the text in place and the scroll position stays.
	const entry = useQuery(
		trpc.journal.read.queryOptions(
			{ campaignId, path },
			{ refetchInterval: REFRESH_MS },
		),
	);
	return (
		<article lang="fr" className="grid gap-2">
			<button
				type="button"
				className="text-oxblood justify-self-start text-sm underline"
				onClick={onBack}
			>
				← Retour au Journal
			</button>
			{entry.isError && <p>Cette entrée n'est plus dans le Journal.</p>}
			{entry.data && (
				<>
					<h3 className="text-xl">{entry.data.title}</h3>
					{parseBlocks(entry.data.body).map((b, i) =>
						b.type === "heading" ? (
							<h4 key={i} className="font-display mt-2">
								{b.text}
							</h4>
						) : b.type === "list" ? (
							<ul key={i} className="list-disc pl-5">
								{b.items.map((item) => (
									<li key={item}>
										<Inlines text={item} onOpen={onOpen} />
									</li>
								))}
							</ul>
						) : (
							<p key={i} className="font-serif leading-relaxed">
								<Inlines text={b.text} onOpen={onOpen} />
							</p>
						),
					)}
				</>
			)}
		</article>
	);
}

/** The Journal tab: the Game Master's Journal Entries, listed and read in place. */
export function JournalPanel({ campaignId }: { campaignId: string }) {
	const [open, setOpen] = useState<string | null>(null);
	const list = useQuery(
		trpc.journal.list.queryOptions(
			{ campaignId },
			{ refetchInterval: REFRESH_MS },
		),
	);

	if (open)
		return (
			<Entry
				campaignId={campaignId}
				path={open}
				onOpen={setOpen}
				onBack={() => setOpen(null)}
			/>
		);
	const entries = list.data?.entries ?? [];
	return (
		<div lang="fr">
			{entries.length === 0 ? (
				<p className="text-muted-foreground italic">
					Le Journal est vide pour l'instant.
				</p>
			) : (
				<ul className="grid gap-2">
					{entries.map((e) => (
						<li key={e.path}>
							<button
								type="button"
								className="frame-restrained w-full px-3 py-2 text-left"
								onClick={() => setOpen(e.path)}
							>
								<span className="block font-serif text-lg">{e.title}</span>
								{e.summary && (
									<span className="text-muted-foreground block text-sm">
										{e.summary}
									</span>
								)}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
