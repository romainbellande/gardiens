import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";

import { invalidateLore, TAB_ID } from "./lore-queries";
import {
	CLOSED_BY,
	flagLabels,
	type RevertView,
	RoundRecord,
} from "./round-record";

type Props = { campaignId: string; readOnly: boolean };

/** The Rounds tab: every Round of the Campaign, newest first, and the selected Round's record. */
export function RoundHistory({ campaignId, readOnly }: Props) {
	const queryClient = useQueryClient();
	const [selected, setSelected] = useState<number>();
	const [reverted, setReverted] = useState<{
		number: number;
		result: RevertView;
	}>();
	const list = useQuery(trpc.history.list.queryOptions({ campaignId }));
	const rows = list.data ?? [];
	const number = selected ?? rows[0]?.number;
	const record = useQuery({
		...trpc.history.record.queryOptions({ campaignId, number: number ?? 1 }),
		enabled: number !== undefined,
		// A re-run Chronicle finishes in the background: follow it until it is done.
		refetchInterval: (q) => (q.state.data?.chronicle.running ? 2_000 : false),
	});

	const refresh = () => {
		for (const key of [
			trpc.history.list.queryKey(),
			trpc.history.record.queryKey(),
			trpc.promotion.waiting.queryKey(),
		])
			void queryClient.invalidateQueries({ queryKey: key });
	};
	const options = {
		onSettled: refresh,
		onError: (e: { message: string }) => toast.error(e.message),
	};
	const revert = useMutation(
		trpc.history.revert.mutationOptions({
			...options,
			onSuccess: (result, vars) => {
				setReverted({ number: vars.number, result });
				invalidateLore(queryClient);
			},
		}),
	);
	const retry = useMutation(trpc.history.retry.mutationOptions(options));
	const reopen = useMutation(trpc.history.reopen.mutationOptions(options));
	const rerun = useMutation(
		trpc.history.rerunChronicle.mutationOptions(options),
	);
	const dismiss = useMutation(
		trpc.history.dismissChronicle.mutationOptions(options),
	);
	const acknowledge = useMutation(
		trpc.history.acknowledge.mutationOptions(options),
	);
	const busy = [revert, retry, reopen, rerun, dismiss, acknowledge].some(
		(m) => m.isPending,
	);

	if (list.isSuccess && rows.length === 0)
		return (
			<p className="text-muted-foreground p-6 text-sm">
				Aucun Round joué pour l'instant.
			</p>
		);
	const target = { campaignId, number: number ?? 1 };
	return (
		<div className="grid min-h-0 grid-cols-[14rem_1fr]">
			<nav aria-label="Rounds" className="min-h-0 overflow-y-auto border-r">
				<ul>
					{rows.map((r) => (
						<li key={r.number}>
							<button
								type="button"
								aria-current={r.number === number ? "true" : undefined}
								onClick={() => setSelected(r.number)}
								className={`grid w-full gap-0.5 px-3 py-2 text-left text-sm ${r.number === number ? "bg-muted/60" : "hover:bg-muted/30"}`}
							>
								<span className="font-semibold">Round {r.number}</span>
								<span className="text-muted-foreground text-xs">
									{r.closedBy ? CLOSED_BY[r.closedBy] : "—"}
									{r.defaultActions > 0 && ` · ${r.defaultActions} par défaut`}
								</span>
								{flagLabels(r.flags).length > 0 && (
									<span className="text-oxblood text-xs">
										{flagLabels(r.flags).join(" · ")}
									</span>
								)}
							</button>
						</li>
					))}
				</ul>
			</nav>
			<div className="min-h-0 overflow-y-auto">
				{record.data && (
					<RoundRecord
						record={record.data}
						readOnly={readOnly}
						busy={busy}
						revertResult={
							reverted?.number === record.data.number ? reverted.result : null
						}
						onRevert={() => revert.mutate({ ...target, sessionId: TAB_ID })}
						onRetry={() => retry.mutate({ campaignId })}
						onReopen={() => reopen.mutate({ campaignId })}
						onRerunChronicle={() => rerun.mutate(target)}
						onDismissChronicle={(exit) => dismiss.mutate({ ...target, exit })}
						onAcknowledge={() => acknowledge.mutate(target)}
					/>
				)}
			</div>
		</div>
	);
}
