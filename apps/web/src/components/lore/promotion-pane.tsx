import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useState } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";

import { invalidateLore, TAB_ID } from "./lore-queries";
import { PromotionReview, promotionNotice } from "./promotion-review";

type Props = {
	campaignId: string;
	ended: boolean;
	/** "Take the World's text" succeeded: the Entry is open under the Author's lock. */
	onOpenEntry: (path: string) => void;
};

const codeOf = (error: unknown) =>
	error instanceof TRPCClientError
		? (error.data as { code?: string } | undefined)?.code
		: undefined;

/** Connects the Promotion review to the `promotion` router; each choice refreshes the review. */
export function PromotionPane({ campaignId, ended, onOpenEntry }: Props) {
	const queryClient = useQueryClient();
	const [notice, setNotice] = useState<{ chunkId: string; text: string }>();
	const chunks = useQuery(trpc.promotion.chunks.queryOptions({ campaignId }));
	const base = { campaignId, sessionId: TAB_ID };

	const handlers = {
		onMutate: () => setNotice(undefined),
		onSettled: () => invalidateLore(queryClient),
		// On the chunk while it is listed; the toast still tells when the reload drops it.
		onError: (error: unknown, vars: { chunkId: string }) => {
			const text = promotionNotice(
				codeOf(error),
				error instanceof Error ? error.message : String(error),
			);
			setNotice({ chunkId: vars.chunkId, text });
			toast.error(text);
		},
	};
	const promote = useMutation(
		trpc.promotion.promote.mutationOptions({
			...handlers,
			onSuccess: () => toast.success("Appliqué au Monde"),
		}),
	);
	const resolve = useMutation(
		trpc.promotion.resolve.mutationOptions({
			...handlers,
			onSuccess: (r) => {
				toast.success("Conflit résolu");
				if (r.session) onOpenEntry(r.path);
			},
		}),
	);
	const dismiss = useMutation(
		trpc.promotion.dismiss.mutationOptions({
			...handlers,
			onSuccess: () => toast.success("Écarté : pas pour le Monde"),
		}),
	);

	return (
		<PromotionReview
			chunks={chunks.data ?? []}
			isLoading={chunks.isLoading}
			ended={ended}
			busy={promote.isPending || resolve.isPending || dismiss.isPending}
			notice={notice}
			onApply={(chunkId) => promote.mutate({ ...base, chunkId })}
			onResolve={(chunkId, choice) =>
				resolve.mutate({ ...base, chunkId, choice })
			}
			onDismiss={(chunkId) => dismiss.mutate({ ...base, chunkId })}
		/>
	);
}
