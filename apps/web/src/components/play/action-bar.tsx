import { Button } from "@gardiens/ui/components/button";
import { Textarea } from "@gardiens/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { readyLabel } from "@/lib/play-ui";
import { trpc } from "@/utils/trpc";

import type { PlayState } from "./types";

/** Written Actions are capped server-side too. */
const WRITTEN_MAX = 400;
/** A typed Action is saved this long after the last key, so the Timer can submit it unsent. */
const SAVE_DELAY_MS = 600;

/** With the Round Timer off, any Player closes the Round once every other Player is Ready. */
export function CloseRoundButton({
	state,
	className,
}: {
	state: PlayState;
	className?: string;
}) {
	const queryClient = useQueryClient();
	const close = useMutation(
		trpc.round.close.mutationOptions({
			onSettled: () =>
				queryClient.invalidateQueries({
					queryKey: trpc.round.state.queryKey({ campaignId: state.campaignId }),
				}),
		}),
	);
	if (!state.canClose) return null;
	return (
		<Button
			type="button"
			variant="outline"
			className={className}
			disabled={close.isPending}
			onClick={() => close.mutate({ campaignId: state.campaignId })}
		>
			Clore le Round
		</Button>
	);
}

/**
 * The docked Action bar: numbered Choices, a Written Action box and the ready button. Picking or
 * typing only selects; « Je suis prêt·e » confirms, and any change after that un-readies.
 */
export function ActionBar({
	state,
	withClose = false,
}: {
	state: PlayState;
	/** Phones have no left pane: the close button joins the bar. */
	withClose?: boolean;
}) {
	const { campaignId, me } = state;
	const queryClient = useQueryClient();
	const refresh = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.round.state.queryKey({ campaignId }),
		});
	const setAction = useMutation(
		trpc.round.setAction.mutationOptions({ onSettled: refresh }),
	);
	const clearAction = useMutation(
		trpc.round.clearAction.mutationOptions({ onSettled: refresh }),
	);
	const setReady = useMutation(
		trpc.round.setReady.mutationOptions({ onSettled: refresh }),
	);

	const draft = me?.draft ?? null;
	// null: show what the server holds; a string: what the Player is typing right now.
	const [typed, setTyped] = useState<string | null>(null);
	const saved = draft?.kind === "written" ? draft.text : "";
	const value = typed ?? saved;
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);

	if (!me) {
		return (
			<p className="p-3 text-sm" role="status">
				Vous n'avez pas de personnage dans cette Campagne.
			</p>
		);
	}
	const open = state.phase === "open";

	const saveWritten = (text: string) => {
		clearTimeout(timer.current);
		if (text.trim() === "") clearAction.mutate({ campaignId });
		else
			setAction.mutate({
				campaignId,
				action: { kind: "written", text: text.trim() },
			});
	};
	const type = (text: string) => {
		setTyped(text);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => saveWritten(text), SAVE_DELAY_MS);
	};
	const pick = (index: number) => {
		clearTimeout(timer.current);
		setTyped(null);
		setAction.mutate({ campaignId, action: { kind: "choice", index } });
	};
	const toggleReady = () => {
		if (!me.ready && typed !== null && typed !== saved) saveWritten(typed);
		setReady.mutate({ campaignId, ready: !me.ready });
	};

	const picked = draft?.kind === "choice" ? draft.text : null;

	return (
		<section aria-label="Actions" className="grid gap-3">
			{me.choices.length > 0 && (
				<ol className="choices m-0 gap-2 p-0">
					{me.choices.map((text, i) => (
						<li key={text} className="list-none">
							<button
								type="button"
								className="choice"
								aria-pressed={picked === text}
								disabled={!open}
								onClick={() => pick(i)}
							>
								{picked === text && (
									<span aria-hidden="true" className="choice-marker" />
								)}
								<span aria-hidden="true" className="choice-num">
									{i + 1}
								</span>
								<span className="choice-text">{text}</span>
							</button>
						</li>
					))}
				</ol>
			)}
			<div className="grid gap-1">
				<label htmlFor="written-action" className="eyebrow">
					Ou agissez avec vos mots
				</label>
				<Textarea
					id="written-action"
					value={value}
					maxLength={WRITTEN_MAX}
					disabled={!open}
					placeholder="Je…"
					onChange={(e) => type(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
							e.preventDefault();
							toggleReady();
						}
					}}
				/>
				<p className="text-muted-foreground text-xs tabular-nums">
					{value.length}/{WRITTEN_MAX} · Ctrl+Entrée pour confirmer
				</p>
			</div>
			{!picked && value.trim() === "" && (
				<p className="text-muted-foreground text-sm">
					Sans action, votre personnage fait ceci : {me.defaultAction}
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<Button
					type="button"
					aria-pressed={me.ready}
					disabled={!open}
					onClick={toggleReady}
					className="min-h-11 flex-1"
				>
					{me.ready ? "✓ " : ""}
					{readyLabel(me.pronoun)}
				</Button>
				{withClose && <CloseRoundButton state={state} className="min-h-11" />}
			</div>
		</section>
	);
}
