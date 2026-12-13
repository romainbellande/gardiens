export type ScopeCampaign = { id: string; name: string; status: string };

type Props = {
	worldName: string;
	campaigns: ScopeCampaign[];
	/** Selected Campaign id; undefined is the World. */
	value?: string;
	onChange: (campaignId?: string) => void;
};

/** Switches the Lore workspace between the World and one of its Campaigns. */
export function ScopeSelect({ worldName, campaigns, value, onChange }: Props) {
	return (
		<label className="flex items-center gap-2">
			Portée
			<select
				className="bg-background border-input rounded-sm border px-1 py-0.5"
				aria-label="Portée"
				value={value ?? ""}
				onChange={(e) => onChange(e.target.value || undefined)}
			>
				<option value="">Monde : {worldName}</option>
				{campaigns.map((c) => (
					<option key={c.id} value={c.id}>
						Campagne : {c.name}
						{c.status === "ended" ? " (terminée)" : ""}
					</option>
				))}
			</select>
		</label>
	);
}
