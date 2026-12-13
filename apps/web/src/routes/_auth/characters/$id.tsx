import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { SheetEditor } from "@/components/character/sheet-editor";
import Loader from "@/components/loader";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/characters/$id")({
	component: CharacterSheet,
});

function CharacterSheet() {
	const { id } = Route.useParams();
	const queryClient = useQueryClient();
	const character = useQuery(trpc.character.get.queryOptions({ id }));
	const refresh = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.character.get.queryKey({ id }),
		});
	const save = useMutation(
		trpc.character.update.mutationOptions({
			onSuccess: () => {
				toast.success("Fiche enregistrée");
				return refresh();
			},
			onError: (e) => toast.error(e.message),
		}),
	);
	const validate = useMutation(
		trpc.character.validate.mutationOptions({
			onSuccess: () => {
				toast.success("Personnage validé");
				return refresh();
			},
			onError: (e) => toast.error(e.message),
		}),
	);

	if (!character.data) return <Loader />;
	const c = character.data;
	return (
		<div className="mx-auto max-w-6xl p-4 sm:p-6">
			<SheetEditor
				// Remount on a fresh server copy so the draft matches what was stored.
				key={JSON.stringify([c.build, c.profile, c.validated])}
				initialBuild={c.build}
				initialProfile={c.profile}
				locked={c.locked}
				validated={c.validated}
				saving={save.isPending || validate.isPending}
				onSave={(build, profile) => save.mutate({ id, build, profile })}
				onValidate={() => validate.mutate({ id })}
			/>
		</div>
	);
}
