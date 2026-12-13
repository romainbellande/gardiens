import {
	buildLoreIndex,
	LORE_INDEX_TOKEN_BUDGET,
} from "@gardiens/lore/index-tier";

type Props = {
	scope: "world" | "campaign";
	entries: Parameters<typeof buildLoreIndex>[0];
};

/**
 * Campaign-scope workspaces warn once the GM's Lore index has dropped to the folder tier. World
 * scope stays silent: the GM never reads a World's Lore directly.
 */
export function IndexTierWarning({ scope, entries }: Props) {
	if (scope !== "campaign") return null;
	if (buildLoreIndex(entries, LORE_INDEX_TOKEN_BUDGET).tier !== "folder")
		return null;
	return (
		<p
			role="status"
			className="bg-muted text-gold-hi border-b px-3 py-1 text-sm"
		>
			Le Maître du Jeu ne voit plus qu'une liste de dossiers avec leurs
			effectifs : les entrées non protégées sont trop nombreuses pour son index
			complet. Il les consulte dossier par dossier ; les entrées protégées
			restent listées en entier.
		</p>
	);
}
